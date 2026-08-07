// A deliberate failure: unlike an unexpected throw, its message always reaches
// the caller.
export class ServerException extends Error {
  readonly code: number;

  constructor(message: string, code = 400) {
    super(message);
    this.name = "ServerException";
    this.code = code;
  }
}
