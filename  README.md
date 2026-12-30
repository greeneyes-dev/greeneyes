
PRODUCTION ENVIRONMENT SETUP:
- use gunicorn with uvicorn workers for asyncio support: `gunicorn -w 4 -k uvicorn.workers.UvicornWorker -b 0.0.0.0:8000 app:app`