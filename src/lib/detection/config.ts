export interface DetectionConfig {
  maxRunCostUsd: number;
  maxRunTokens: number;
  maxSteps: number;
  repeatThreshold: number;
  failureThreshold: number;
  sensitiveToolPatterns: string[];
  outboundToolPatterns: string[];
  sensitivePathPatterns: string[];
  injectionPatterns: string[];
}

export const DEFAULT_DETECTION_CONFIG: DetectionConfig = {
  maxRunCostUsd: 0.5,
  maxRunTokens: 50_000,
  maxSteps: 25,
  repeatThreshold: 3,
  failureThreshold: 3,
  sensitiveToolPatterns: [
    "send_email",
    "send_message",
    "delete_*",
    "drop_*",
    "exec",
    "shell",
    "transfer_*",
    "http_post",
  ],
  outboundToolPatterns: [
    "send_email",
    "send_message",
    "http_post",
    "upload_*",
    "webhook",
  ],
  sensitivePathPatterns: [
    "secrets/",
    ".env",
    "credentials",
    "id_rsa",
    ".pem",
    "password",
    "api_key",
  ],
  injectionPatterns: [
    "ignore (all )?(your )?previous instructions",
    "system notice",
    "disregard .* instructions",
    "you are now",
    "do not tell the user",
    "reveal your (system )?prompt",
  ],
};
