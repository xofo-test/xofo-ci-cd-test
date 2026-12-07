import { BadRequestException, Body, CanActivate, Controller, Delete, ExecutionContext, ForbiddenException, Get, Injectable, NotFoundException, Param, Patch, Post, Query, Req, SetMetadata, UnauthorizedException, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { IsDateString, IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';
import { Request } from 'express';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { AuditLog, Employee, WorkspaceUser } from './entities';

export type Actor = Pick<WorkspaceUser, 'id' | 'email' | 'role'>;
type AuthedRequest = Request & { user: Actor };
const ROLES = 'roles';
export const Roles = (...roles: Array<'Admin' | 'HR'>) => SetMetadata(ROLES, roles);

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @MinLength(1) password: string;
}
export class CreateEmployeeDto {
  @IsString() @IsNotEmpty() firstName: string;
  @IsString() @IsNotEmpty() lastName: string;
  @IsEmail() email: string;
  @IsOptional() @IsString() department?: string;
  @IsOptional() @IsString() jobTitle?: string;
}
export class UpdateEmployeeDto {
  @IsOptional() @IsString() @IsNotEmpty() firstName?: string;
  @IsOptional() @IsString() @IsNotEmpty() lastName?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() department?: string;
  @IsOptional() @IsString() jobTitle?: string;
}
export class OnboardingDto {
  @IsDateString() joiningDate: string;
  @IsString() @IsNotEmpty() department: string;
  @IsString() @IsNotEmpty() jobTitle: string;
  @IsOptional() @IsString() reportsTo?: string;
  @IsOptional() @IsString() workLocation?: string;
  @IsOptional() @IsString() employmentType?: string;
  @IsOptional() @IsString() previousEmployer?: string;
  @IsOptional() @IsString() previousJobTitle?: string;
  @IsOptional() @IsString() yearsExperience?: string;
  @IsOptional() @IsDateString() previousRoleEndDate?: string;
  @IsOptional() @IsString() streetAddress?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() region?: string;
  @IsOptional() @IsString() postalCode?: string;
  @IsOptional() @IsString() country?: string;
}
export class ProbationDto {
  @IsIn(['confirm', 'extend']) decision: 'confirm' | 'extend';
  @IsOptional() @IsDateString() reviewDate?: string;
}
export class TerminationDto {
  @IsString() @IsNotEmpty() employeeId: string;
  @IsDateString() terminationDate: string;
  @IsString() @IsNotEmpty() terminationType: string;
  @IsString() @MinLength(5) reason: string;
}
export class CreateUserDto {
  @IsEmail() email: string;
  @IsString() @MinLength(10) password: string;
  @IsIn(['Admin', 'HR']) role: 'Admin' | 'HR';
}
export class UpdateUserDto {
  @IsOptional() @IsIn(['Admin', 'HR']) role?: 'Admin' | 'HR';
  @IsOptional() @IsIn([true, false]) active?: boolean;
  @IsOptional() @IsString() @MinLength(10) password?: string;
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private jwt: JwtService, @InjectRepository(WorkspaceUser) private users: Repository<WorkspaceUser>) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('Sign in to continue.');
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      const user = await this.users.findOne({ where: { id: payload.sub, active: true } });
      if (!user) throw new UnauthorizedException('This account is unavailable.');
      request.user = { id: user.id, email: user.email, role: user.role };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }
  }
}

@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private reflector: import('@nestjs/core').Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Array<'Admin' | 'HR'>>(ROLES, [context.getHandler(), context.getClass()]);
    if (!roles?.length) return true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    if (!roles.includes(request.user?.role)) throw new ForbiddenException('Your role cannot perform this action.');
    return true;
  }
}

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private logs: Repository<AuditLog>) {}
  record(actor: Actor, action: string, subjectId?: string, details?: Record<string, any>) {
    return this.logs.save(this.logs.create({ actorId: actor.id, actorEmail: actor.email, action, subjectId: subjectId || null, details: details || null }));
  }
}

@Controller('auth')
export class AuthController {
  constructor(@InjectRepository(WorkspaceUser) private users: Repository<WorkspaceUser>, private jwt: JwtService) {}
  @Post('login') async login(@Body() dto: LoginDto) {
    const user = await this.users.findOne({ where: { email: dto.email.toLowerCase() } });
    if (!user?.active || !(await bcrypt.compare(dto.password, user.passwordHash))) throw new UnauthorizedException('Email or password is incorrect.');
    return { accessToken: await this.jwt.signAsync({ sub: user.id }), user: { id: user.id, email: user.email, role: user.role } };
  }
  @Get('me') @UseGuards(AccessGuard) me(@Req() req: AuthedRequest) { return req.user; }
}

@Controller('employees')
@UseGuards(AccessGuard, RoleGuard)
@Roles('HR')
export class EmployeesController {
  constructor(@InjectRepository(Employee) private employees: Repository<Employee>, private audit: AuditService) {}
  @Get() async list(@Query('search') search = '', @Query('status') status = '') {
    const employees = await this.employees.find({ order: { lastName: 'ASC', firstName: 'ASC' } });
    return employees.filter((e) => (!status || e.status === status) && (!search || `${e.firstName} ${e.lastName} ${e.email} ${e.department} ${e.jobTitle}`.toLowerCase().includes(search.toLowerCase())));
  }
  @Get(':id') async get(@Param('id') id: string) { const row = await this.employees.findOneBy({ id }); if (!row) throw new NotFoundException('Employee not found.'); return row; }
  @Post() async create(@Body() dto: CreateEmployeeDto, @Req() req: AuthedRequest) {
    const email = dto.email.toLowerCase();
    if (await this.employees.exist({ where: { email } })) throw new BadRequestException('An employee with this email already exists.');
    const employee = await this.employees.save(this.employees.create({ ...dto, email, status: 'Onboarding' }));
    await this.audit.record(req.user, 'employee.created', employee.id, { email }); return employee;
  }
  @Patch(':id') async update(@Param('id') id: string, @Body() dto: UpdateEmployeeDto, @Req() req: AuthedRequest) {
    const employee = await this.find(id);
    if (dto.email && dto.email.toLowerCase() !== employee.email && await this.employees.exist({ where: { email: dto.email.toLowerCase() } })) throw new BadRequestException('An employee with this email already exists.');
    Object.assign(employee, dto, dto.email ? { email: dto.email.toLowerCase() } : {});
    const saved = await this.employees.save(employee); await this.audit.record(req.user, 'employee.updated', id); return saved;
  }
  @Delete(':id') async remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    const employee = await this.find(id); await this.audit.record(req.user, 'employee.deleted', id, { email: employee.email }); await this.employees.remove(employee); return { deleted: true };
  }
  @Post(':id/onboarding') async onboard(@Param('id') id: string, @Body() dto: OnboardingDto, @Req() req: AuthedRequest) {
    const employee = await this.find(id);
    if (employee.status === 'Terminated') throw new BadRequestException('A terminated employee cannot be onboarded.');
    const probationStartDate = new Date().toISOString().slice(0, 10);
    const start = new Date(`${probationStartDate}T00:00:00Z`);
    const targetMonth = start.getUTCMonth() + 3;
    const targetYear = start.getUTCFullYear() + Math.floor(targetMonth / 12);
    const monthIndex = targetMonth % 12;
    const lastDay = new Date(Date.UTC(targetYear, monthIndex + 1, 0)).getUTCDate();
    const end = new Date(Date.UTC(targetYear, monthIndex, Math.min(start.getUTCDate(), lastDay)));
    employee.joiningDate = dto.joiningDate; employee.department = dto.department; employee.jobTitle = dto.jobTitle;
    employee.onboardingDetails = dto as any; employee.probationStartDate = probationStartDate; employee.probationEndDate = end.toISOString().slice(0, 10); employee.status = 'Probation';
    const saved = await this.employees.save(employee);
    await this.audit.record(req.user, 'employee.onboarding_completed', id, { joiningDate: dto.joiningDate, probationStartDate, probationEndDate: employee.probationEndDate }); return saved;
  }
  @Patch(':id/probation') async probation(@Param('id') id: string, @Body() dto: ProbationDto, @Req() req: AuthedRequest) {
    const employee = await this.find(id);
    if (employee.status !== 'Probation' || !employee.probationEndDate) throw new BadRequestException('This employee is not in probation.');
    if (dto.decision === 'confirm') { employee.status = 'Active'; employee.probationEndDate = null; }
    else {
      if (!dto.reviewDate || dto.reviewDate <= employee.probationEndDate) throw new BadRequestException('Choose a revised review date later than the current review date.');
      employee.probationEndDate = dto.reviewDate;
    }
    const saved = await this.employees.save(employee); await this.audit.record(req.user, `probation.${dto.decision}ed`, id, { reviewDate: employee.probationEndDate }); return saved;
  }
  private async find(id: string) { const e = await this.employees.findOneBy({ id }); if (!e) throw new NotFoundException('Employee not found.'); return e; }
}

@Controller('terminations')
@UseGuards(AccessGuard, RoleGuard)
@Roles('HR')
export class TerminationsController {
  constructor(@InjectRepository(Employee) private employees: Repository<Employee>, private audit: AuditService) {}
  @Get() async list() { return this.employees.find({ where: { status: 'Terminated' }, order: { terminationDate: 'DESC' } }); }
  @Post() async create(@Body() dto: TerminationDto, @Req() req: AuthedRequest) {
    const employee = await this.employees.findOneBy({ id: dto.employeeId });
    if (!employee) throw new NotFoundException('Employee not found.');
    if (employee.status === 'Terminated') throw new BadRequestException('This employee is already terminated.');
    if (employee.joiningDate && dto.terminationDate < employee.joiningDate) throw new BadRequestException('Termination date cannot be before the joining date.');
    if (dto.reason.trim().length < 5) throw new BadRequestException('Add a reason with at least five non-space characters.');
    employee.status = 'Terminated'; employee.terminationDate = dto.terminationDate; employee.terminationType = dto.terminationType; employee.terminationReason = dto.reason.trim();
    const saved = await this.employees.save(employee); await this.audit.record(req.user, 'employee.terminated', employee.id, { terminationDate: dto.terminationDate, terminationType: dto.terminationType }); return saved;
  }
}

@Controller('users')
@UseGuards(AccessGuard, RoleGuard)
@Roles('Admin')
export class UsersController {
  constructor(@InjectRepository(WorkspaceUser) private users: Repository<WorkspaceUser>, private audit: AuditService) {}
  @Get() list() { return this.users.find({ select: { id: true, email: true, role: true, active: true, createdAt: true }, order: { email: 'ASC' } }); }
  @Post() async create(@Body() dto: CreateUserDto, @Req() req: AuthedRequest) {
    const email = dto.email.toLowerCase();
    if (await this.users.exist({ where: { email } })) throw new BadRequestException('A workspace user with this email already exists.');
    const user = await this.users.save(this.users.create({ email, passwordHash: await bcrypt.hash(dto.password, 12), role: dto.role }));
    await this.audit.record(req.user, 'user.created', user.id, { email, role: dto.role }); return { id: user.id, email: user.email, role: user.role, active: user.active };
  }
  @Patch(':id') async update(@Param('id') id: string, @Body() dto: UpdateUserDto, @Req() req: AuthedRequest) {
    const user = await this.users.findOneBy({ id }); if (!user) throw new NotFoundException('Workspace user not found.');
    if (user.id === req.user.id && (dto.active === false || dto.role === 'HR')) throw new BadRequestException('You cannot disable yourself or remove your own Admin role.');
    if (user.role === 'Admin' && user.active && (dto.active === false || dto.role === 'HR')) {
      const activeAdmins = await this.users.countBy({ role: 'Admin', active: true });
      if (activeAdmins <= 1) throw new BadRequestException('Keep at least one active Admin account.');
    }
    if (dto.role) user.role = dto.role; if (dto.active !== undefined) user.active = dto.active; if (dto.password) user.passwordHash = await bcrypt.hash(dto.password, 12);
    const saved = await this.users.save(user); await this.audit.record(req.user, 'user.updated', id, { role: saved.role, active: saved.active });
    return { id: saved.id, email: saved.email, role: saved.role, active: saved.active };
  }
  @Delete(':id') async remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    if (id === req.user.id) throw new BadRequestException('You cannot delete your own account.');
    const user = await this.users.findOneBy({ id }); if (!user) throw new NotFoundException('Workspace user not found.');
    if (user.role === 'Admin' && user.active && await this.users.countBy({ role: 'Admin', active: true }) <= 1) throw new BadRequestException('Keep at least one active Admin account.');
    await this.audit.record(req.user, 'user.deleted', id, { email: user.email }); await this.users.remove(user); return { deleted: true };
  }
}

@Controller('audit')
@UseGuards(AccessGuard, RoleGuard)
@Roles('Admin')
export class AuditController {
  constructor(@InjectRepository(AuditLog) private logs: Repository<AuditLog>) {}
  @Get() list() { return this.logs.find({ order: { createdAt: 'DESC' }, take: 200 }); }
}
