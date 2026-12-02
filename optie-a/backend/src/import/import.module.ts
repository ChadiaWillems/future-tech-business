import {
  BadRequestException, Controller, Module, Param, Post, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../common/auth-user';
import { DemoDataService } from '../demo-data';
import { TasksModule } from '../tasks/tasks.module';
import { IMPORT_TYPES, ImportService, ImportType } from './import.service';

/** An import changes everyone's data (including catalogue prices): admin only. */
@Controller('import')
@Roles('admin')
export class ImportController {
  constructor(private readonly service: ImportService) {}

  /**
   * POST /import/:type with a CSV in the field "file" (multipart/form-data).
   * :type = companies | contacts | quotes | products. Responds with an import report.
   * Order: companies (and products) first, then contacts and quotes.
   */
  @Post(':type')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  import(@Param('type') type: string, @UploadedFile() file?: Express.Multer.File) {
    if (!IMPORT_TYPES.includes(type as ImportType)) {
      throw new BadRequestException('Onbekende soort lijst.');
    }
    if (!file) throw new BadRequestException('Kies eerst een bestand.');
    return this.service.import(type as ImportType, file.originalname, file.buffer);
  }
}

@Module({ imports: [TasksModule], controllers: [ImportController], providers: [ImportService, DemoDataService] })
export class ImportModule {}
