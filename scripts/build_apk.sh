#!/usr/bin/env bash
# 自健 FitSelf · APK 构建脚本（不依赖 Gradle/Flutter，直接用 Android SDK 构建工具链）
# 用法：VERSION_NAME=1.0.0 VERSION_CODE=1 ./scripts/build_apk.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/android-sdk}}"
BT_VERSION="${BUILD_TOOLS_VERSION:-35.0.0}"
BT="$SDK/build-tools/$BT_VERSION"
PLATFORM_JAR="$SDK/platforms/android-35/android.jar"
MIN_SDK=29
TARGET_SDK=35

VERSION_NAME="${VERSION_NAME:-1.0.0}"
VERSION_CODE="${VERSION_CODE:-1}"

if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ]; then
  JAVAC="$JAVA_HOME/bin/javac"; KEYTOOL="$JAVA_HOME/bin/keytool"
elif [ -x "$HOME/tools/jdk17/bin/javac" ]; then
  JAVAC="$HOME/tools/jdk17/bin/javac"; KEYTOOL="$HOME/tools/jdk17/bin/keytool"
else
  JAVAC="$(command -v javac)"; KEYTOOL="$(command -v keytool)"
fi

for f in "$BT/aapt2" "$BT/d8" "$BT/zipalign" "$BT/apksigner" "$PLATFORM_JAR"; do
  [ -e "$f" ] || { echo "缺少构建工具: $f" >&2; exit 1; }
done

echo "==> 版本 v$VERSION_NAME ($VERSION_CODE) | build-tools $BT_VERSION | minSdk $MIN_SDK targetSdk $TARGET_SDK"
OUT="$ROOT/build"; rm -rf "$OUT"; mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex" "$OUT/reszip" "$ROOT/dist"

if [ ! -f "$ROOT/app/res/mipmap-xxxhdpi/ic_launcher.png" ]; then
  echo "==> 生成应用图标 (scripts/make_icons.py)"
  python3 "$ROOT/scripts/make_icons.py"
fi

echo "==> 1/6 编译资源 (aapt2 compile)"
"$BT/aapt2" compile --dir "$ROOT/app/res" -o "$OUT/reszip/res.zip"

echo "==> 2/6 链接资源与清单 (aapt2 link)"
"$BT/aapt2" link -o "$OUT/base.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$ROOT/app/AndroidManifest.xml" \
  --java "$OUT/gen" \
  -A "$ROOT/app/assets" \
  --min-sdk-version "$MIN_SDK" --target-sdk-version "$TARGET_SDK" \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --auto-add-overlay \
  "$OUT/reszip/res.zip"

echo "==> 3/6 编译 Java (javac --release 11)"
find "$ROOT/app/src" "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
"$JAVAC" --release 11 -encoding UTF-8 -nowarn -classpath "$PLATFORM_JAR" -d "$OUT/classes" @"$OUT/sources.txt"

echo "==> 4/6 转 DEX (d8)"
find "$OUT/classes" -name '*.class' > "$OUT/classes.txt"
"$BT/d8" --release --min-api "$MIN_SDK" --lib "$PLATFORM_JAR" --output "$OUT/dex" @"$OUT/classes.txt"

echo "==> 5/6 打包 classes.dex + zipalign"
python3 - "$OUT/base.apk" "$OUT/dex/classes.dex" "$OUT/unsigned.apk" <<'PY'
import sys, zipfile, shutil
src, dex, dst = sys.argv[1:4]
shutil.copy(src, dst)
with zipfile.ZipFile(dst, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
PY
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

echo "==> 6/6 签名 (apksigner)"
KS="$ROOT/app/keystore/fitself.jks"
if [ ! -f "$KS" ] && [ -f "$KS.b64" ]; then
  mkdir -p "$(dirname "$KS")"
  base64 -d "$KS.b64" > "$KS"
  echo "    已从 fitself.jks.b64 还原签名密钥（保证后续版本可覆盖升级）"
fi
if [ ! -f "$KS" ]; then
  mkdir -p "$(dirname "$KS")"
  "$KEYTOOL" -genkeypair -keystore "$KS" -alias fitself -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass fitself2026 -keypass fitself2026 \
    -dname "CN=FitSelf, OU=Personal, O=FitSelf, L=Luanda, C=AO" >/dev/null 2>&1
  echo "    已生成签名密钥 $KS（自用，请保留同一密钥以便后续覆盖升级）"
fi
APK="$ROOT/dist/fit-self-v$VERSION_NAME.apk"
"$BT/apksigner" sign --ks "$KS" --ks-key-alias fitself --ks-pass pass:fitself2026 --key-pass pass:fitself2026 \
  --min-sdk-version "$MIN_SDK" --out "$APK" "$OUT/aligned.apk"
rm -f "$APK.idsig"
"$BT/apksigner" verify "$APK"

echo "==> 构建完成"
ls -lh "$APK"
SHA=$(sha256sum "$APK" | awk '{print $1}')
SIZE=$(stat -c %s "$APK")
echo "SHA256=$SHA"
echo "SIZE=$SIZE"
echo "$SHA" > "$ROOT/dist/fit-self-v$VERSION_NAME.apk.sha256"
"$BT/aapt2" dump badging "$APK" | head -4