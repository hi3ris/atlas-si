FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY index.html ./
COPY lib ./lib
COPY fonts ./fonts
COPY assets ./assets
COPY projets ./projets
COPY serveur ./serveur
COPY docs/agents.md docs/guide.md ./docs/
USER node
EXPOSE 8080
CMD ["node", "serveur/index.mjs"]
