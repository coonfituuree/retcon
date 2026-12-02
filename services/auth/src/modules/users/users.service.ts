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
import type { EntityManager, Repository } from 'typeorm';
import { OrganizationsService } from '../organizations/organizations.service';
import type { CreateUserDto } from './dto/create-user.dto';
import type { ListUsersQueryDto } from './dto/list-users-query.dto';
import type { UpdateUserDto } from './dto/update-user.dto';
import { User } from './entities/user.entity';
import { publicUser } from '../../shared/utils/user-response';

export interface CreateUserRecordInput {
  tenantId: string;
  email: string;
  passwordHash: string;
  role: Role;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    private readonly config: ConfigService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  private repo(tx?: EntityManager): Repository<User> {
    return tx ? tx.getRepository(User) : this.usersRepo;
  }

  async hashPassword(password: string): Promise<string> {
    return hash(password, this.config.getOrThrow<number>('auth.bcryptSaltRounds'));
  }

  async findById(id: string, tx?: EntityManager): Promise<User> {
    const user = await this.repo(tx).findOne({
      where: { id },
    });

    if (!user) throw new NotFoundException('User does not exist');

    return user;
  }

  async findByEmailForAuth(email: string, tx?: EntityManager): Promise<User | null> {
    return this.repo(tx)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.organization', 'organization')
      .where('user.email = :email', { email: email.trim().toLowerCase() })
      .getOne();
  }

  async findActiveById(id: string, tx?: EntityManager): Promise<User | null> {
    return this.repo(tx).findOne({
      where: { id, active: true },
      relations: { organization: true },
    });
  }

  async findByIdWithPassword(
    id: string,
    tenantId: string,
    tx?: EntityManager,
  ): Promise<User | null> {
    return this.repo(tx)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id })
      .andWhere('user.tenantId = :tenantId', { tenantId })
      .andWhere('user.active = true')
      .getOne();
  }

  async createUserRecord(input: CreateUserRecordInput, tx?: EntityManager): Promise<User> {
    return this.repo(tx).save({
      id: randomUUID(),
      tenantId: input.tenantId,
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role,
    });
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
    tx?: EntityManager,
  ): Promise<void> {
    await this.repo(tx).update({ id: userId }, { passwordHash });
  }

  async me(actor: Principal) {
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

  async listUsers(actor: Principal, query: ListUsersQueryDto) {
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

  async getUser(actor: Principal, id: string) {
    const user = await this.usersRepo.findOneBy({ id, tenantId: actor.tenantId });
    if (!user) throw new NotFoundException('User does not exist');
    return publicUser(user);
  }

  async createUser(actor: Principal, input: CreateUserDto) {
    const organization = await this.organizationsService.findActiveById(actor.tenantId);
    if (!organization) throw new ForbiddenException('Organization is inactive');

    const passwordHash = await this.hashPassword(input.password);
    const user = await this.createUserRecord({
      tenantId: actor.tenantId,
      email: input.email,
      passwordHash,
      role: input.role,
    });
    return publicUser(user);
  }

  async updateUser(actor: Principal, id: string, input: UpdateUserDto) {
    const user = await this.usersRepo.findOneBy({ id, tenantId: actor.tenantId });
    if (!user) throw new NotFoundException('User does not exist');

    if (id === actor.sub && input.active === false) {
      throw new BadRequestException('Cannot deactivate your own account');
    }
    if (id === actor.sub && input.role !== undefined && input.role !== 'ADMIN') {
      throw new BadRequestException('Cannot demote your own admin role');
    }

    const demotingOrDeactivatingAdmin =
      user.role === 'ADMIN' &&
      user.active &&
      ((input.role !== undefined && input.role !== 'ADMIN') || input.active === false);

    if (demotingOrDeactivatingAdmin) {
      const activeAdmins = await this.usersRepo.countBy({
        tenantId: actor.tenantId,
        role: 'ADMIN',
        active: true,
      });
      if (activeAdmins <= 1) {
        throw new BadRequestException('Organization must retain at least one active admin');
      }
    }

    if (input.email !== undefined) user.email = input.email;
    if (input.role !== undefined) user.role = input.role;
    if (input.active !== undefined) user.active = input.active;
    if (input.password !== undefined) {
      user.passwordHash = await this.hashPassword(input.password);
    }

    const saved = await this.usersRepo.save(user);
    return publicUser(saved);
  }

  async deactivateUser(actor: Principal, id: string) {
    return this.updateUser(actor, id, { active: false });
  }
}
