set dotenv-load := true
set positional-arguments

default:
    @just --list

seed *args:
    bash ./scripts/seed-nextcloud.sh "$@"

unseed *args:
    bash ./scripts/seed-nextcloud.sh --wipe "$@"

android:
    yarn android

ios:
    yarn ios

prebuild *args:
    npx expo prebuild --platform {{ args }}

run *args:
    npx expo run:{{ args }} --device

build-apk:
    eas build --platform android --profile apk --local

build-aab:
    eas build --platform android --profile production --local

build-ipa:
    eas build --platform ios --profile production --local