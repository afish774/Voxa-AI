FROM node:20-slim

# node:20-slim already provides the non-root `node` user (UID 1000)
WORKDIR /app

COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node . .

RUN mkdir -p /home/node/.cache/huggingface && chown -R node:node /app /home/node

USER node

ENV NODE_ENV=production
ENV PORT=7860
ENV HOME=/home/node
ENV XDG_CACHE_HOME=/home/node/.cache
ENV TRANSFORMERS_CACHE=/home/node/.cache/huggingface

EXPOSE 7860

CMD ["npm", "start"]
