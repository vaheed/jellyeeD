# The code is read from this folder when the container starts, so after a change only this is needed:
#   docker compose restart customize
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /customize
COPY . /customize
CMD ["python", "signup.py"]
