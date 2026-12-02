FROM python:3.13.18-slim-bookworm@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3
COPY requirements.txt /worker/requirements.txt
RUN python -m pip install --no-cache-dir --only-binary=:all: --requirement /worker/requirements.txt
COPY pdf-worker.py /worker/pdf-worker.py
WORKDIR /worker
USER 65534:65534
ENTRYPOINT ["python", "-I", "-B", "/worker/pdf-worker.py"]
