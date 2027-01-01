import { underReview } from '../organizations/company';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Principal, Role } from '@retcon/contracts';
import { hash } from 'bcrypt';
import { DataSource, IsNull } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import type { AuthFeatures } from '../../config/auth-features.config';
import { AuthChallenge } from '../auth/entities/auth-challenge.entity';
import { AuthSession } from '../auth/entities/auth-session.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { OrganizationsService } from '../organizations/organizations.service';
import type { CreateUserDto } from './dto/create-user.dto';
import type { ListUsersQueryDto } from './dto/list-users-query.dto';
import type { UpdateUserDto } from './dto/update-user.dto';
import { User } from './entities/user.entity';
import { publicUser } from '../../shared/utils/user-response';

export interface CreateUserRecordInput {
  tenantId: string;
  email: string;
  passwordHash: string | null;
  displayName?: string | null;
  picture?: string | null;
  emailVerifiedAt?: Date | null;
  emailConfirmationRequired?: boolean;
  role: Role;
}

@Injectable()
export class UsersService {
  public constructor(
    private readonly db: DataSource,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    private readonly config: ConfigService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  private repo(tx?: EntityManager): Repository<User> {
    return tx ? tx.getRepository(User) : this.usersRepo;
  }

  public async hashPassword(password: string): Promise<string> {
    return hash(password, this.config.getOrThrow<number>('auth.bcryptSaltRounds'));
  }

  public async findByEmailForAuth(email: string, tx?: EntityManager): Promise<User | null> {
    return this.repo(tx)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.organization', 'organization')
      .where('user.email = :email', { email: email.trim().toLowerCase() })
      .getOne();
  }

  public async findActiveById(id: string, tx?: EntityManager): Promise<User | null> {
    return this.repo(tx).findOne({
      where: { id, active: true },
      relations: { organization: true },
    });
  }

  public async findActiveForAuth(id: string, tx?: EntityManager): Promise<User | null> {
    const query = this.repo(tx)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id AND user.active = true', { id });
    if (tx) query.setLock('pessimistic_write');
    const user = await query.getOne();
    if (!user) return null;
    const organization = await this.organizationsService.findActiveById(user.tenantId, tx);
    if (!organization) return null;
    user.organization = organization;
    return user;
  }

  // Only verification may run before activation. Never return this account as a login principal.
  public async findForVerification(id: string, tx: EntityManager): Promise<User | null> {
    const user = await tx
      .getRepository(User)
      .findOne({ where: { id, active: true }, lock: { mode: 'pessimistic_write' } });
    if (!user || user.emailVerifiedAt) return null;
    const company = await tx.getRepository(Organization).findOneBy({ id: user.tenantId });
    return company && (company.active || underReview(company.reviewStatus)) ? user : null;
  }

  public async createUserRecord(input: CreateUserRecordInput, tx?: EntityManager): Promise<User> {
    const users = this.repo(tx);
    return users.save(
      users.create({
        id: randomUUID(),
        ...input,
        email: input.email.trim().toLowerCase(),
        displayName: input.displayName ?? null,
        picture: input.picture ?? null,
        emailVerifiedAt: input.emailVerifiedAt ?? null,
        emailConfirmationRequired:
          input.emailConfirmationRequired ??
          (!input.emailVerifiedAt &&
            this.config.getOrThrow<AuthFeatures>('authFeatures').emailVerificationRequired),
        twoFactorEnabled: false,
        securityVersion: 0,
        active: true,
      }),
    );
  }

  public async updateProfile(actor: Principal, displayName: string) {
    await this.usersRepo.update(
      { id: actor.sub, tenantId: actor.tenantId, active: true },
      { displayName },
    );
    return this.me(actor);
  }

  public async me(actor: Principal) {
    const user = await this.usersRepo.findOne({
      where: {
        id: actor.sub,
        tenantId: actor.tenantId,
        active: true,
      },
      relations: { organization: true },
    });
    if (!user || !user.organization?.active) throw new NotFoundException('User not found');
    return publicUser(user);
  }

  public async listUsers(actor: Principal, query: ListUsersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const qb = this.usersRepo
      .createQueryBuilder('user')
      .where('user.tenantId = :tenantId', { tenantId: actor.tenantId });

    if (query.role !== undefined) {
      qb.andWhere('user.role = :role', { role: query.role });
    }
    if (query.active !== undefined) {
      qb.andWhere('user.active = :active', { active: query.active });
    }
    if (query.search) {
      const escaped = query.search.replace(/[\\%_]/g, '\\$&');
      qb.andWhere("user.email LIKE :search ESCAPE '\\'", { search: `%${escaped}%` });
    }

    const [users, total] = await qb
      .orderBy('user.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: users.map(publicUser),
      total,
      page,
      limit,
    };
  }

  public async getUser(actor: Principal, id: string) {
    const user = await this.usersRepo.findOneBy({ id, tenantId: actor.tenantId });
    if (!user) throw new NotFoundException('User does not exist');
    return publicUser(user);
  }

  public async createUser(actor: Principal, input: CreateUserDto) {
    const passwordHash = await this.hashPassword(input.password);
    return this.db.transaction(async (tx) => {
      const organization = await tx.getRepository(Organization).findOne({
        where: { id: actor.tenantId, active: true },
        lock: { mode: 'pessimistic_read' },
      });
      if (!organization) throw new ForbiddenException('Organization is inactive');
      const user = await this.createUserRecord(
        {
          tenantId: actor.tenantId,
          email: input.email,
          passwordHash,
          role: input.role,
        },
        tx,
      );
      return publicUser(user);
    });
  }

  public async updateUser(actor: Principal, id: string, input: UpdateUserDto) {
    if (id === actor.sub && input.active === false) {
      throw new BadRequestException('Cannot deactivate your own account');
    }
    if (id === actor.sub && input.role !== undefined && input.role !== 'ADMIN') {
      throw new BadRequestException('Cannot demote your own admin role');
    }
    const passwordHash =
      input.password === undefined ? undefined : await this.hashPassword(input.password);

    return this.db.transaction(async (tx) => {
      const company = await tx.getRepository(Organization).findOne({
        where: { id: actor.tenantId, active: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!company) throw new ForbiddenException('Organization is inactive');
      const users = this.repo(tx);
      const user = await users.findOne({
        where: { id, tenantId: actor.tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('User does not exist');

      const adminRemoved =
        user.role === 'ADMIN' &&
        user.active &&
        ((input.role !== undefined && input.role !== 'ADMIN') || input.active === false);
      if (
        adminRemoved &&
        (await users.countBy({ tenantId: actor.tenantId, role: 'ADMIN', active: true })) <= 1
      ) {
        throw new BadRequestException('Organization must retain at least one active admin');
      }

      const email = input.email;
      const emailChanged = email !== undefined && email !== user.email;
      if (emailChanged) {
        user.email = email;
        user.emailVerifiedAt = null;
        user.emailConfirmationRequired ||=
          user.twoFactorEnabled ||
          this.config.getOrThrow<AuthFeatures>('authFeatures').emailVerificationRequired;
      }
      if (input.role !== undefined) user.role = input.role;
      if (input.active !== undefined) user.active = input.active;
      if (passwordHash !== undefined) user.passwordHash = passwordHash;
      if (emailChanged || passwordHash !== undefined || input.active === false) {
        user.securityVersion += 1;
        await tx.getRepository(AuthChallenge).delete({ userId: user.id });
        await tx
          .getRepository(AuthSession)
          .update({ userId: user.id, revokedAt: IsNull() }, { revokedAt: new Date() });
      }
      return publicUser(await users.save(user));
    });
  }

  public async deactivateUser(actor: Principal, id: string) {
    return this.updateUser(actor, id, { active: false });
  }
}
