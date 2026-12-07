import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditController, AuditService, AccessGuard, AuthController, EmployeesController, RoleGuard, TerminationsController, UsersController } from './api';
import { AuditLog, Employee, WorkspaceUser } from './entities';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres', url: process.env.DATABASE_URL,
      entities: [WorkspaceUser, Employee, AuditLog],
      synchronize: process.env.NODE_ENV !== 'production' || process.env.DB_SYNC === 'true',
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
    }),
    TypeOrmModule.forFeature([WorkspaceUser, Employee, AuditLog]),
    JwtModule.register({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '8h' } }),
  ],
  controllers: [AuthController, EmployeesController, TerminationsController, UsersController, AuditController],
  providers: [AuditService, AccessGuard, RoleGuard],
})
export class AppModule {}
