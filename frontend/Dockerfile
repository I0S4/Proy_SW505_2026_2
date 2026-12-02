# Contenedor "web" de la guía de despliegue: compila React y sirve los archivos estáticos.
# Nginx de entrada (deploy/nginx, Integrante 3) envía /api a la API y el resto a este contenedor.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# false = usa la API real en /api. Solo para demostraciones sin backend: --build-arg VITE_USE_MOCKS=true
ARG VITE_USE_MOCKS=false
ENV VITE_USE_MOCKS=$VITE_USE_MOCKS
RUN npm run build

FROM nginx:stable-alpine
COPY nginx-web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost/ >/dev/null || exit 1
