import { randomUUID } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Principal } from '@retcon/contracts';
import type { EntityManager, Repository } from 'typeorm';
import { Organization } from './entities/organization.entity';
import type { UpdateOrganizationDto } from './dto/update-organization.dto';
import { publicOrganization } from '../../shared/utils/organization-response';

@Injectable()
export class OrganizationsService {
  public constructor(
    @InjectRepository(Organization)
    private readonly organizationsRepo: Repository<Organization>,
  ) {}

  private repo(tx?: EntityManager): Repository<Organization> {
    return tx ? tx.getRepository(Organization) : this.organizationsRepo;
  }

  public async createOrganization(name: string, tx?: EntityManager): Promise<Organization> {
    return this.repo(tx).save({
      id: randomUUID(),
      name: name.trim(),
      active: true,
    });
  }

  private async findById(id: string, tx?: EntityManager): Promise<Organization> {
    const organization = await this.repo(tx).findOneBy({ id });
    if (!organization) throw new NotFoundException('Organization not found');
    return organization;
  }

  public async findActiveById(id: string, tx?: EntityManager): Promise<Organization | null> {
    return this.repo(tx).findOneBy({ id, active: true });
  }

  public async getCurrent(actor: Principal) {
    const organization = await this.findById(actor.tenantId);
    if (!organization.active) throw new ForbiddenException('Organization is inactive');
    return publicOrganization(organization);
  }

  public async getById(actor: Principal, id: string) {
    if (id !== actor.tenantId) throw new ForbiddenException('Cross-tenant access denied');
    return this.getCurrent(actor);
  }

  public async updateCurrent(actor: Principal, input: UpdateOrganizationDto) {
    const organization = await this.findById(actor.tenantId);
    if (!organization.active) throw new ForbiddenException('Organization is inactive');
    if (input.name !== undefined) {
      organization.name = input.name;
    }
    const updated = await this.organizationsRepo.save(organization);
    return publicOrganization(updated);
  }
}
