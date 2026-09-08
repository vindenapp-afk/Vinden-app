import { HttpException } from '@nestjs/common';

export class DomainException extends HttpException {
  public readonly type: string;
  public readonly code: string;

  constructor(
    code: string,
    message: string,
    status: number = 422,
    public readonly details?: unknown
  ) {
    super(message, status);
    this.code = code;
    this.type = `https://api.hatch.app/errors/${code}`;
  }
}
