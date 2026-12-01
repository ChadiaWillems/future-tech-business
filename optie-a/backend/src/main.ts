import { BadRequestException, Logger, ValidationError, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

/** class-validator's default messages are English; users get our own Dutch messages instead. */
const ENGLISH_DEFAULT = /\b(must|should|property)\b/;

function userFriendly(error: ValidationError): string[] {
  const own = Object.values(error.constraints ?? {}).map((m) => (ENGLISH_DEFAULT.test(m) ? 'Controleer de ingevulde gegevens.' : m));
  return [...own, ...(error.children ?? []).flatMap(userFriendly)];
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      stopAtFirstError: true,
      exceptionFactory: (errors: ValidationError[]) => new BadRequestException([...new Set(errors.flatMap(userFriendly))]),
    }),
  );
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`API running on http://localhost:${port}`, 'Zitwerk');
}
void bootstrap();
