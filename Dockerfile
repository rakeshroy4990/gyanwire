# Multi-stage: Vite UI build + Spring Boot gyanwire-server fat jar.
FROM node:20-alpine AS ui-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY client ./client
COPY vite.config.js ./
ARG VITE_GOOGLE_OAUTH_CLIENT_ID=
ARG VITE_BACKEND_URL=https://gyanwire-r5eanyyt6a-el.a.run.app
ENV VITE_GOOGLE_OAUTH_CLIENT_ID=$VITE_GOOGLE_OAUTH_CLIENT_ID
ENV VITE_BACKEND_URL=$VITE_BACKEND_URL
RUN npm run build

FROM eclipse-temurin:21-jdk-noble AS api-build
WORKDIR /app
COPY gyanwire-server ./gyanwire-server
WORKDIR /app/gyanwire-server
RUN chmod +x ./gradlew && ./gradlew bootJar --no-daemon && \
    mkdir -p /opt/duckdb/extensions && \
    (./gradlew prepareDuckDbExtensions --no-daemon -PduckdbExtDir=/opt/duckdb/extensions || true)

# DuckDB JNI (libduckdb_java.so) requires glibc — Alpine (musl) fails with UnsatisfiedLinkError.
FROM eclipse-temurin:21-jre-noble AS runtime
WORKDIR /app
ENV PORT=8080
ENV HOST=0.0.0.0
ENV DUCKDB_EXTENSION_DIR=/opt/duckdb/extensions
COPY --from=api-build /app/gyanwire-server/build/libs/*.jar /app/app.jar
COPY --from=api-build /opt/duckdb/extensions /opt/duckdb/extensions
COPY --from=ui-build /app/dist /app/dist
RUN chmod -R a+rX /opt/duckdb/extensions
EXPOSE 8080
USER nobody
CMD ["java", "-XX:MaxRAMPercentage=45.0", "-jar", "/app/app.jar"]
