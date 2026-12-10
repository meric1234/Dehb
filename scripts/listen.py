#!/usr/bin/env python3
"""Bir ses dosyasını Gemini'ye dinletip ses tasarımcısı gözüyle değerlendirme alır.

Kullanım: python3 scripts/listen.py <ses_dosyası>
Anahtar: GEMINI_API_KEY ortam değişkeni, yoksa depo kökündeki .env dosyası.
"""
import os
import sys
from pathlib import Path

from google import genai
from google.genai import errors

# İlk tercih gemini-2.5-flash; hesapta kapalıysa (404) sıradakine geçilir. GEMINI_MODEL ile değiştirilebilir.
MODELS = [m for m in [os.environ.get("GEMINI_MODEL"), "gemini-2.5-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"] if m]
PROMPT = (
    "Bu ses dosyasını bir ses tasarımcısı gözüyle dinle ve değerlendir: "
    "1) Genel atmosferi ve kulağa hoş gelme durumu nasıl? "
    "2) Yapay/metalik tını, kulak tırmalayan keskin frekans, boğukluk veya rahatsız edici gürültü var mı? "
    "3) Bas-tiz dengesi ve arka plan katmanları nasıl iyileştirilebilir? "
    "Somut ve teknik öneriler ver."
)
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


def load_api_key() -> str:
    key = os.environ.get("GEMINI_API_KEY")
    if key:
        return key
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            name, value = line.split("=", 1)
            if name.strip().removeprefix("export ").strip() == "GEMINI_API_KEY":
                return value.strip().strip('"').strip("'")
    sys.exit("GEMINI_API_KEY bulunamadı: ortam değişkeni olarak ya da .env dosyasında tanımla.")


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("Kullanım: python3 scripts/listen.py <ses_dosyası>")
    path = Path(sys.argv[1])
    if not path.is_file():
        sys.exit(f"Dosya bulunamadı: {path}")

    client = genai.Client(api_key=load_api_key())
    uploaded = client.files.upload(file=str(path))
    try:
        result, model = None, None
        for model in MODELS:
            try:
                result = client.models.generate_content(model=model, contents=[PROMPT, uploaded]).text
                break
            except errors.APIError as err:
                # 404: model hesapta kapalı; 429/5xx: model yoğun. İkisinde de sıradaki modele geç.
                if err.code not in (404, 429, 500, 503):
                    raise
                print(f"({model} kullanılamıyor [{err.code}], sıradaki model deneniyor)", file=sys.stderr)
        if result is None:
            sys.exit("Hiçbir model kullanılamadı: " + ", ".join(MODELS))
    finally:
        try:
            client.files.delete(name=uploaded.name)
        except Exception as err:  # temizlik başarısız olsa da sonucu kaybetme
            print(f"(Uyarı: geçici dosya silinemedi: {err})", file=sys.stderr)
    print(f"=== {path.name} ({model}) ===")
    print(result)


if __name__ == "__main__":
    main()
