type LogFields = Record<string, unknown>;

function format(prefix: string, message: string, fields?: LogFields) {
  const ts = new Date().toISOString();
  const extra = fields ? ` ${JSON.stringify(fields)}` : "";
  return `[${ts}] [${prefix}] ${message}${extra}`;
}

export const log = {
  info(message: string, fields?: LogFields) {
    console.log(format("INFO", message, fields));
  },
  warn(message: string, fields?: LogFields) {
    console.warn(format("WARN", message, fields));
  },
  error(message: string, fields?: LogFields) {
    console.error(format("ERROR", message, fields));
  },
  exception(message: string, err: unknown, fields?: LogFields) {
    const e =
      err instanceof Error
        ? { name: err.name, message: err.message, stack: err.stack }
        : { thrown: String(err) };
    console.error(format("ERROR", message, { ...fields, ...e }));
  },
};
