import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('workspace_users')
export class WorkspaceUser {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) email: string;
  @Column() passwordHash: string;
  @Column({ type: 'varchar', length: 16, default: 'HR' }) role: 'Admin' | 'HR';
  @Column({ default: true }) active: boolean;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('employees')
export class Employee {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() firstName: string;
  @Column() lastName: string;
  @Column({ unique: true }) email: string;
  @Column({ default: '' }) department: string;
  @Column({ default: '' }) jobTitle: string;
  @Column({ type: 'date', nullable: true }) joiningDate: string | null;
  @Column({ default: 'Active' }) status: 'Active' | 'Onboarding' | 'Probation' | 'Terminated';
  @Column({ type: 'date', nullable: true }) probationStartDate: string | null;
  @Column({ type: 'date', nullable: true }) probationEndDate: string | null;
  @Column({ type: 'jsonb', nullable: true }) onboardingDetails: Record<string, any> | null;
  @Column({ type: 'date', nullable: true }) terminationDate: string | null;
  @Column({ type: 'varchar', nullable: true }) terminationType: string | null;
  @Column({ type: 'text', nullable: true }) terminationReason: string | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() actorId: string;
  @Column() actorEmail: string;
  @Column() action: string;
  @Column({ nullable: true }) subjectId: string | null;
  @Column({ type: 'jsonb', nullable: true }) details: Record<string, any> | null;
  @CreateDateColumn() createdAt: Date;
}
