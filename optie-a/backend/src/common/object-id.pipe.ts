import { BadRequestException, PipeTransform } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

/** Rejects route parameters that are not a valid MongoDB id. */
export class ObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isValidObjectId(value)) throw new BadRequestException('Deze pagina bestaat niet (meer).');
    return value;
  }
}
