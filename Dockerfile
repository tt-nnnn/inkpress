FROM node:22-alpine

WORKDIR /app

# 零运行时依赖：只需要 Node 与项目文件
COPY package.json server.js ./
COPY src ./src
COPY public ./public
COPY seed ./seed
COPY scripts ./scripts
COPY LICENSE ./

ENV NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0 \
    INKPRESS_DATA=/data

RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8787

CMD ["node", "server.js"]
