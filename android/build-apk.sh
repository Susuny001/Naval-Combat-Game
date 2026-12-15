#!/usr/bin/env bash
# Android build is opt-in. It does not modify the normal site entry point.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/.."
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
bv="${ANDROID_BUILD_TOOLS_VERSION:-35.0.1}"
jar="${ANDROID_JAR:-$sdk/platforms/android-35/android.jar}"
bt="${ANDROID_BUILD_TOOLS:-$sdk/build-tools/$bv}"
for item in "$jar" "$bt/lib/d8.jar" "$bt/lib/apksigner.jar" "$bt/aapt2" "$bt/zipalign"; do
  if [ ! -f "$item" ]; then echo "Missing Android SDK component: $item" >&2; exit 2; fi
done
if [ -n "${ECJ_JAR:-}" ]; then
  test -f "$ECJ_JAR"
  compile=(java -jar "$ECJ_JAR" -8 -proc:none -encoding UTF-8)
else
  command -v javac >/dev/null
  compile=(javac -source 8 -target 8 -proc:none -encoding UTF-8)
fi

mkdir -p "$here/build"
stage="$(mktemp -d "$here/build/pack-XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage/assets/site" "$stage/classes" "$stage/dex" "$stage/test"
npm run build
node "$here/package-web.mjs" "$stage/assets/site"
src="$here/src/main"
inputs=()
while IFS= read -r file; do inputs+=("$file"); done < <(find "$src/java" -name '*.java' | LC_ALL=C sort)
"${compile[@]}" -d "$stage/test" "$src/java/io/github/susuny001/tideline/Origin.java" "$here/test/OriginSelfTest.java"
java -cp "$stage/test" io.github.susuny001.tideline.OriginSelfTest
"${compile[@]}" -classpath "$jar" -d "$stage/classes" "${inputs[@]}"
classes=()
while IFS= read -r file; do classes+=("$file"); done < <(find "$stage/classes" -name '*.class' | LC_ALL=C sort)
java -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --release --lib "$jar" --min-api 26 --output "$stage/dex" "${classes[@]}"
"$bt/aapt2" compile --dir "$src/res" -o "$stage/resources.zip"
"$bt/aapt2" link -o "$stage/unsigned.apk" -I "$jar" --manifest "$src/AndroidManifest.xml" -A "$stage/assets" "$stage/resources.zip"
python3 -B - "$stage" <<'ADD_DEX'
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import sys
p=Path(sys.argv[1])
dex=list((p/"dex").glob("classes*.dex"))
assert dex and any(x.name=="classes.dex" for x in dex)
with ZipFile(p/"unsigned.apk","a",compression=ZIP_DEFLATED) as out:
    for f in dex:
        out.write(f,f.name)
ADD_DEX
"$bt/zipalign" -f 4 "$stage/unsigned.apk" "$stage/aligned.apk"

if [ -z "${APK_KEYSTORE:-}" ]; then
  # A private local sideload key, not a Play release key. Keep it for upgrades.
  APK_KEYSTORE="$here/build/sideload.jks"
  APK_KEY_ALIAS=tideline
  export APK_KEYSTORE_PASSWORD=android APK_KEY_PASSWORD=android
  if [ ! -f "$APK_KEYSTORE" ]; then
    (umask 077; keytool -genkeypair -storetype JKS -keystore "$APK_KEYSTORE" -storepass:env APK_KEYSTORE_PASSWORD \
      -keypass:env APK_KEY_PASSWORD -alias "$APK_KEY_ALIAS" -keyalg RSA -keysize 3072 \
      -validity 10000 -dname "CN=Tideline Sideload, O=Naval Combat Game" -noprompt)
  fi
else
  : "${APK_KEY_ALIAS:?Set APK_KEY_ALIAS for the provided signing key}"
  : "${APK_KEYSTORE_PASSWORD:?Set APK_KEYSTORE_PASSWORD in the environment}"
  export APK_KEYSTORE_PASSWORD
  export APK_KEY_PASSWORD="${APK_KEY_PASSWORD:-$APK_KEYSTORE_PASSWORD}"
fi
apk="$here/build/Tideline-1.1.0-android.apk"
java -jar "$bt/lib/apksigner.jar" sign --ks "$APK_KEYSTORE" --ks-key-alias "$APK_KEY_ALIAS" \
  --ks-pass env:APK_KEYSTORE_PASSWORD --key-pass env:APK_KEY_PASSWORD \
  --min-sdk-version 26 --v1-signing-enabled false --v2-signing-enabled true \
  --v3-signing-enabled true --v4-signing-enabled false \
  --out "$stage/release.apk" "$stage/aligned.apk"
java -jar "$bt/lib/apksigner.jar" verify --verbose --print-certs "$stage/release.apk"
"$bt/zipalign" -c 4 "$stage/release.apk"
badging="$("$bt/aapt2" dump badging "$stage/release.apk")"
printf '%s\n' "$badging" | grep -E "^(package:|minSdkVersion:|sdkVersion:|targetSdkVersion:|launchable-activity:)"
printf '%s\n' "$badging" | grep -Eq "^(minSdkVersion|sdkVersion):'26'$"
printf '%s\n' "$badging" | grep -Fxq "targetSdkVersion:'35'"
python3 -B "$here/verify-package.py" "$stage/release.apk"
mv -f -- "$stage/release.apk" "$apk"
sha256sum "$apk"
