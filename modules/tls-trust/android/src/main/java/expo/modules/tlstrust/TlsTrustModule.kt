package expo.modules.tlstrust

import android.net.Uri
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Dispatcher
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.internal.http.HttpMethod
import okhttp3.internal.tls.OkHostnameVerifier
import okio.BufferedSink
import okio.source
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

class UntrustedCertException(val cert: X509Certificate) : CertificateException()

internal fun shouldSkipHostnameVerification(pinned: Set<String>, leafSha256: String?): Boolean =
  leafSha256 != null && pinned.contains(leafSha256)

class TlsTrustModule : Module() {
  private val pins = ConcurrentHashMap<String, Set<String>>()
  private val dispatcher = Dispatcher()

  private val defaultTrust: X509TrustManager by lazy {
    val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    tmf.init(null as java.security.KeyStore?)
    tmf.trustManagers.first { it is X509TrustManager } as X509TrustManager
  }

  private fun sha256Hex(cert: X509Certificate): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(cert.encoded)
    return digest.joinToString(":") { "%02X".format(it) }
  }

  private fun hostKey(url: HttpUrl): String {
    val port = if (url.port != -1) url.port else if (url.scheme == "https") 443 else 80
    return "${url.host}:$port"
  }

  private fun iso(date: java.util.Date): String {
    val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
    fmt.timeZone = TimeZone.getTimeZone("UTC")
    return fmt.format(date)
  }

  private fun clientFor(hostKey: String): OkHttpClient {
    val pinned = pins[hostKey] ?: emptySet()
    val trustManager = object : X509TrustManager {
      override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}
      override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
        val leaf = chain.first()
        if (pinned.contains(sha256Hex(leaf))) return
        try {
          defaultTrust.checkServerTrusted(chain, authType)
        } catch (e: CertificateException) {
          throw UntrustedCertException(leaf)
        }
      }
      override fun getAcceptedIssuers(): Array<X509Certificate> = defaultTrust.acceptedIssuers
    }
    val sslContext = SSLContext.getInstance("TLS")
    sslContext.init(null, arrayOf<TrustManager>(trustManager), null)
    return OkHttpClient.Builder()
      .dispatcher(dispatcher)
      .sslSocketFactory(sslContext.socketFactory, trustManager)
      .hostnameVerifier(
        HostnameVerifier { hostname, session ->
          val leafSha = try {
            (session.peerCertificates.firstOrNull() as? X509Certificate)?.let { sha256Hex(it) }
          } catch (e: Exception) {
            null
          }
          if (shouldSkipHostnameVerification(pinned, leafSha)) true
          else OkHostnameVerifier.verify(hostname, session)
        }
      )
      .build()
  }

  override fun definition() = ModuleDefinition {
    Name("TlsTrust")

    Function("setPins") { map: Map<String, List<String>> ->
      pins.clear()
      map.forEach { (host, list) -> pins[host] = list.map { it.uppercase() }.toSet() }
    }

    AsyncFunction("request") { params: Map<String, Any?>, promise: Promise ->
      send(params, promise, transfer = false) {
        val method = params["method"] as? String ?: "GET"
        val bodyB64 = params["bodyBase64"] as? String
        val body = bodyB64?.let { Base64.decode(it, Base64.DEFAULT).toRequestBody(null) }
          ?: if (HttpMethod.requiresRequestBody(method)) ByteArray(0).toRequestBody(null) else null
        method to body
      }
    }

    AsyncFunction("download") { params: Map<String, Any?>, promise: Promise ->
      send(params, promise, transfer = true, saveTo = File(requireNotNull(Uri.parse(params["fileUri"] as String).path))) {
        "GET" to null
      }
    }

    AsyncFunction("upload") { params: Map<String, Any?>, promise: Promise ->
      send(params, promise, transfer = true) {
        @Suppress("UNCHECKED_CAST")
        val fields = (params["fields"] as? Map<String, String>) ?: emptyMap()
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
        fields.forEach { (name, value) -> body.addFormDataPart(name, value) }
        val mimeType = (params["mimeType"] as? String ?: "application/octet-stream").toMediaTypeOrNull()
        body.addFormDataPart(
          "file",
          params["fileName"] as String,
          UriRequestBody(Uri.parse(params["fileUri"] as String), mimeType),
        )
        "POST" to OneShotBody(body.build())
      }
    }
  }

  private class OneShotBody(private val body: RequestBody) : RequestBody() {
    override fun contentType(): MediaType? = body.contentType()

    override fun contentLength(): Long = body.contentLength()

    override fun writeTo(sink: BufferedSink) = body.writeTo(sink)

    override fun isOneShot(): Boolean = true
  }

  private inner class UriRequestBody(private val uri: Uri, private val mimeType: MediaType?) : RequestBody() {
    private val resolver = requireNotNull(appContext.reactContext).contentResolver

    override fun contentType(): MediaType? = mimeType

    override fun contentLength(): Long =
      resolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L

    override fun writeTo(sink: BufferedSink) {
      val stream = resolver.openInputStream(uri) ?: throw FileNotFoundException(uri.toString())
      stream.source().use { sink.writeAll(it) }
    }
  }

  private fun send(
    params: Map<String, Any?>,
    promise: Promise,
    transfer: Boolean,
    saveTo: File? = null,
    methodAndBody: () -> Pair<String, RequestBody?>,
  ) {
    try {
      @Suppress("UNCHECKED_CAST")
      val headers = (params["headers"] as? Map<String, String>) ?: emptyMap()
      val timeoutMs = (params["timeoutMs"] as? Number)?.toLong() ?: if (transfer) 300000L else 20000L
      val httpUrl = (params["url"] as String).toHttpUrl()
      val client = clientFor(hostKey(httpUrl)).newBuilder()
        .callTimeout(if (transfer) 0L else timeoutMs, TimeUnit.MILLISECONDS)
        .readTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .writeTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .build()

      val (method, body) = methodAndBody()
      val builder = Request.Builder().url(httpUrl).method(method, body)
      headers.forEach { (k, v) -> builder.addHeader(k, v) }

      client.newCall(builder.build()).enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) = fail(e, params, promise)

        override fun onResponse(call: Call, response: Response) {
          try {
            response.use { promise.resolve(describe(it, saveTo)) }
          } catch (e: Throwable) {
            fail(e, params, promise)
          }
        }
      })
    } catch (e: Exception) {
      fail(e, params, promise)
    }
  }

  private fun describe(response: Response, saveTo: File?): Map<String, Any> {
    val saved = saveTo != null && response.isSuccessful
    if (saved) saveTo!!.outputStream().use { output -> response.body?.byteStream()?.copyTo(output) }
    val headers = HashMap<String, String>()
    response.headers.forEach { headers[it.first] = it.second }
    return mapOf(
      "type" to "response",
      "status" to response.code,
      "headers" to headers,
      "bodyBase64" to if (saved) "" else Base64.encodeToString(response.body?.bytes() ?: ByteArray(0), Base64.NO_WRAP),
    )
  }

  private fun fail(error: Throwable, params: Map<String, Any?>, promise: Promise) {
    val untrusted = generateSequence<Throwable>(error) { it.cause }
      .firstOrNull { it is UntrustedCertException } as? UntrustedCertException
    if (untrusted == null) {
      promise.reject("REQUEST_FAILED", error.message ?: "request failed", error)
      return
    }
    val cert = untrusted.cert
    promise.resolve(
      mapOf(
        "type" to "untrusted_cert",
        "host" to hostKey((params["url"] as String).toHttpUrl()),
        "sha256" to sha256Hex(cert),
        "subject" to cert.subjectDN.name,
        "issuer" to cert.issuerDN.name,
        "notBefore" to iso(cert.notBefore),
        "notAfter" to iso(cert.notAfter),
      )
    )
  }
}
