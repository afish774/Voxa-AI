FROM node:20-slim

# Hugging Face Spaces runs containers as non-root UID 1000
RUN useradd -m -u 1000 user

WORKDIR /app

COPY --chown=user:user package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=user:user . .

RUN mkdir -p /home/user/.cache/huggingface && chown -R user:user /app /home/user

USER user

ENV NODE_ENV=production
ENV PORT=7860
ENV HOME=/home/user
ENV XDG_CACHE_HOME=/home/user/.cache
ENV TRANSFORMERS_CACHE=/home/user/.cache/huggingface

EXPOSE 7860

CMD ["npm", "start"]
