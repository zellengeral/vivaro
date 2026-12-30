#!/usr/bin/env bash
# Recria o projeto Android com um conjunto de extras e compila. Uso: native/build-tier.sh <all|hc,qr|ml,qr|0>
# Em caso de erro, escreve as linhas relevantes no resumo da execução (aparece na página da execução, sem abrir o log).
set -uo pipefail
FLAGS="$1"
export VERSION_CODE=$((100 + ${GITHUB_RUN_NUMBER:-1}))
rm -rf android
npx cap add android || exit 1
VIVARO_EXTRAS="$FLAGS" python3 native/apply-android.py || exit 1
case ",$FLAGS," in *,ml,*|*,all,*) NEED_MODEL=1;; *) NEED_MODEL=0;; esac
if [ "$NEED_MODEL" = "1" ]; then
  mkdir -p android/app/src/main/assets
  URL="${MODEL_URL:-https://storage.googleapis.com/mediapipe-models/text_embedder/universal_sentence_encoder/float32/latest/universal_sentence_encoder.tflite}"
  curl -fsSL --retry 3 -o android/app/src/main/assets/embedder_model.tflite "$URL" || rm -f android/app/src/main/assets/embedder_model.tflite
fi
npx cap sync android || exit 1
cd android
./gradlew assembleDebug --no-daemon 2>&1 | tee ../build-"$FLAGS".log
RC=${PIPESTATUS[0]}
if [ "$RC" -ne 0 ]; then
  {
    echo "### ❌ Falhou a compilação com extras = \`$FLAGS\`"
    echo '```'
    grep -nE -A3 "^e: |error:|What went wrong|Could not (find|resolve|get)|Execution failed|Unresolved reference|Duplicate class|Manifest merger|Dependency .* requires|compile against|Android Gradle plugin|is currently compiled|Recommended action" ../build-"$FLAGS".log | head -40
    echo '```'
  } >> "$GITHUB_STEP_SUMMARY"
fi
exit "$RC"
