FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# requirements.txt is maintained by the API implementation, not this deployment example.
COPY api/requirements.txt /app/api/requirements.txt
RUN pip install --no-cache-dir -r /app/api/requirements.txt

COPY api /app/api

EXPOSE 8000
CMD ["uvicorn", "api.v2_main:app", "--host", "0.0.0.0", "--port", "8000"]
