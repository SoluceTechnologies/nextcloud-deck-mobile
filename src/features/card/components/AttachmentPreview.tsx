import { useState } from 'react';
import { Alert, Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ExternalLink, X } from 'lucide-react-native';
import WebView from 'react-native-webview';

import type Attachment from '@/database/models/Attachment';
import { describeMutationError } from '@/services/shared/errors';
import type { CardRemoteRef } from '@/sync/outbox/types';
import type { Account } from '@/types';
import { Button, IconButton, Spinner, Typography, ViewContainer } from '@/ui/components';

import { openFile, saveAttachment } from '../attachmentFile';
import { useAttachmentPreview } from '../hooks/useAttachmentPreview';
import { formatSize } from './AttachmentsSection';
import { ZoomableImage } from './ZoomableImage';

export interface AttachmentPreviewProps {
  attachment: Attachment | null;
  account: Account | null;
  ref_: CardRemoteRef | null;
  onClose: () => void;
}

export function AttachmentPreview({ attachment, account, ref_, onClose }: AttachmentPreviewProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const state = useAttachmentPreview(account, ref_, attachment);
  const [broken, setBroken] = useState(false);
  const [opening, setOpening] = useState(false);

  const failed = state.status === 'failed' || broken;
  const shown = state.status === 'ready' && !broken;

  const open = async () => {
    if (!attachment || !account || !ref_ || opening) return;
    setOpening(true);
    try {
      const uri = state.status === 'ready' ? state.uri : await saveAttachment(account, ref_, attachment);
      await openFile(uri, attachment.mime, attachment.fileName);
    } catch (error) {
      Alert.alert(t('card.preview.failed'), describeMutationError(error));
    } finally {
      setOpening(false);
    }
  };

  return (
    <Modal
      visible={attachment !== null}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
      key={attachment?.id ?? 'none'}
    >
      <GestureHandlerRootView style={styles.flex}>
        <ViewContainer>
          <View
            style={[
              styles.flex,
              { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right },
            ]}
          >
            <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
              <IconButton
                variant="ghost"
                round
                size={40}
                testID="preview-close"
                accessibilityLabel={t('common.close')}
                onPress={onClose}
              >
                <X size={22} color={colors.text} />
              </IconButton>
              <Typography weight="600" numberOfLines={1} ellipsizeMode="middle" accessibilityRole="header" style={styles.title}>
                {attachment?.fileName}
              </Typography>
              {shown ? (
                <IconButton
                  variant="ghost"
                  round
                  size={40}
                  testID="preview-open-externally"
                  accessibilityLabel={t('card.preview.openExternally')}
                  disabled={opening}
                  onPress={open}
                >
                  <ExternalLink size={20} color={colors.text} />
                </IconButton>
              ) : (
                <View style={styles.spacer} />
              )}
            </View>

            {state.status === 'ready' && state.kind === 'document' && !broken ? (
              <WebView
                testID="preview-document"
                source={{ uri: state.uri }}
                originWhitelist={['file://*']}
                allowingReadAccessToURL={state.uri}
                javaScriptEnabled={false}
                startInLoadingState
                renderLoading={() => (
                  <View style={[StyleSheet.absoluteFill, styles.loading, { backgroundColor: colors.background }]}>
                    <Spinner />
                  </View>
                )}
                onError={() => setBroken(true)}
                style={styles.flex}
              />
            ) : (
              <View style={[styles.body, { paddingBottom: insets.bottom + 16 }]}>
                {state.status === 'loading' ? <Spinner testID="preview-spinner" /> : null}
                {state.status === 'ready' && !broken ? (
                  <ZoomableImage testID="preview-image" uri={state.uri} onError={() => setBroken(true)} />
                ) : null}
                {attachment && (failed || state.status === 'unsupported') ? (
                  <View testID="preview-fallback" style={styles.fallback}>
                    <Typography color="secondary" align="center">
                      {t(failed ? 'card.preview.failed' : 'card.preview.unsupported')}
                    </Typography>
                    <Typography variant="caption" color="secondary" align="center">
                      {formatSize(attachment.size)}
                    </Typography>
                    <Button
                      testID="preview-open-externally"
                      variant="secondary"
                      size="small"
                      inline
                      icon={<ExternalLink size={18} color={colors.primary} />}
                      title={t('card.preview.openExternally')}
                      loading={opening}
                      style={styles.open}
                      onPress={open}
                    />
                  </View>
                ) : null}
              </View>
            )}
          </View>
        </ViewContainer>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, textAlign: 'center' },
  spacer: { width: 40 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  loading: { alignItems: 'center', justifyContent: 'center' },
  fallback: { gap: 8, alignItems: 'center' },
  open: { alignSelf: 'center', marginTop: 8 },
});
