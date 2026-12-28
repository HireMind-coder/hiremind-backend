import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "path";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.set("etag", false);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));

app.use("/api/uploads", express.static(path.join(process.cwd(), "uploads")));
app.use("/api", router);

// Global JSON error handler — prevents HTML 500 pages
app.use((err: any, req: any, res: any, next: any) => {
  logger.error({ err, url: req?.originalUrl }, "Global Express error handler caught an exception");
  if (!res.headersSent) {
    res.status(err?.status || err?.statusCode || 500).json({
      error: err?.message || "Internal Server Error",
    });
  }
});

export default app;
