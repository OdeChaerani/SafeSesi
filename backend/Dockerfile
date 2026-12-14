FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
# Jalan sebagai user biasa; hanya logs/ yang perlu bisa ditulis.
RUN useradd --no-create-home app && mkdir -p logs && chown app logs
USER app

EXPOSE 8000
# Railway dan sejenisnya mengisi PORT; exec agar sinyal stop sampai ke uvicorn.
CMD exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}
