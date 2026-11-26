FROM python:3.12-slim
WORKDIR /app
COPY requirements-ml.txt .
RUN pip install --no-cache-dir --extra-index-url https://download.pytorch.org/whl/cpu -r requirements-ml.txt
CMD ["tail", "-f", "/dev/null"]