import { Team, Department } from '@prisma/client';
import { TeamModel } from '../models/team.model';
import { DepartmentModel } from '../models/department.model';
import { ErrorCodes } from '../types';

export class TeamService {
  static async createTeam(name: string, departmentId: string) {
    try {
      // Validate team name
      if (!name || name.trim().length < 1) {
        throw new Error('Team name is required');
      }

      if (name.trim().length > 100) {
        throw new Error('Team name too long (max 100 characters)');
      }

      // Validate department exists
      const department = await DepartmentModel.findById(departmentId);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      if (!department.isActive) {
        throw new Error('Cannot create team in inactive department');
      }

      // Check if team already exists in the department
      const existingTeam = await TeamModel.findByNameAndDepartment(name.trim(), departmentId);
      if (existingTeam) {
        throw new Error(ErrorCodes.TEAM_EXISTS);
      }

      // Create team
      const team = await TeamModel.create({
        name: name.trim(),
        departmentId,
      });

      return team;
    } catch (error) {
      throw error;
    }
  }

  static async getTeamById(id: string) {
    try {
      const team = await TeamModel.findById(id);
      if (!team) {
        throw new Error(ErrorCodes.TEAM_NOT_FOUND);
      }
      return team;
    } catch (error) {
      throw error;
    }
  }

  static async getTeams(filters: {
    page?: number;
    limit?: number;
    departmentId?: string;
    search?: string;
    isActive?: boolean;
  } = {}) {
    try {
      const { teams, total } = await TeamModel.findMany(filters);

      return {
        teams,
        pagination: {
          page: filters.page || 1,
          limit: filters.limit || 10,
          total,
          totalPages: Math.ceil(total / (filters.limit || 10)),
        },
      };
    } catch (error) {
      throw error;
    }
  }

  static async updateTeam(id: string, updateData: { name?: string; departmentId?: string; isActive?: boolean }) {
    try {
      // Find existing team
      const existingTeam = await TeamModel.findById(id);
      if (!existingTeam) {
        throw new Error(ErrorCodes.TEAM_NOT_FOUND);
      }

      // Validate new name if provided
      if (updateData.name) {
        if (!updateData.name || updateData.name.trim().length < 1) {
          throw new Error('Team name is required');
        }

        if (updateData.name.trim().length > 100) {
          throw new Error('Team name too long (max 100 characters)');
        }

        // Check if name already exists in the same department (excluding current team)
        const departmentId = updateData.departmentId || existingTeam.departmentId;
        const existingByName = await TeamModel.findByNameAndDepartment(updateData.name.trim(), departmentId);
        if (existingByName && existingByName.id !== id) {
          throw new Error(ErrorCodes.TEAM_EXISTS);
        }

        updateData.name = updateData.name.trim();
      }

      // Validate new department if provided
      if (updateData.departmentId) {
        const department = await DepartmentModel.findById(updateData.departmentId);
        if (!department) {
          throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
        }

        if (!department.isActive) {
          throw new Error('Cannot move team to inactive department');
        }

        // Check if team name already exists in new department
        if (!updateData.name) {
          const existingInNewDept = await TeamModel.findByNameAndDepartment(existingTeam.name, updateData.departmentId);
          if (existingInNewDept && existingInNewDept.id !== id) {
            throw new Error(ErrorCodes.TEAM_EXISTS);
          }
        }
      }

      // Update team
      const updatedTeam = await TeamModel.update(id, updateData);

      return updatedTeam;
    } catch (error) {
      throw error;
    }
  }

  static async deleteTeam(id: string) {
    try {
      const team = await TeamModel.findById(id);
      if (!team) {
        throw new Error(ErrorCodes.TEAM_NOT_FOUND);
      }

      // Check if team has employees
      const hasEmployees = await TeamModel.hasEmployees(id);
      if (hasEmployees) {
        throw new Error('Cannot delete team with associated employees');
      }

      // Delete team
      await TeamModel.delete(id);

      return { success: true, message: 'Team deleted successfully' };
    } catch (error) {
      throw error;
    }
  }

  static async deactivateTeam(id: string) {
    try {
      const team = await TeamModel.findById(id);
      if (!team) {
        throw new Error(ErrorCodes.TEAM_NOT_FOUND);
      }

      // Deactivate team
      const deactivatedTeam = await TeamModel.update(id, { isActive: false });

      return deactivatedTeam;
    } catch (error) {
      throw error;
    }
  }

  static async activateTeam(id: string) {
    try {
      const team = await TeamModel.findById(id);
      if (!team) {
        throw new Error(ErrorCodes.TEAM_NOT_FOUND);
      }

      // Check if department is active
      const department = await DepartmentModel.findById(team.departmentId);
      if (!department || !department.isActive) {
        throw new Error('Cannot activate team in inactive department');
      }

      // Activate team
      const activatedTeam = await TeamModel.update(id, { isActive: true });

      return activatedTeam;
    } catch (error) {
      throw error;
    }
  }

  static async searchTeams(query: string, filters: {
    departmentId?: string;
    limit?: number;
    isActive?: boolean;
  } = {}) {
    try {
      const { teams } = await TeamModel.findMany({
        search: query,
        departmentId: filters.departmentId,
        limit: filters.limit || 20,
        isActive: filters.isActive,
      });

      return teams;
    } catch (error) {
      throw error;
    }
  }

  static async getTeamsByDepartment(departmentId: string) {
    try {
      // Validate department exists
      const department = await DepartmentModel.findById(departmentId);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      const teams = await TeamModel.findByDepartment(departmentId);

      return teams;
    } catch (error) {
      throw error;
    }
  }

  static async getTeamStatistics(departmentId?: string) {
    try {
      const where: any = {};
      if (departmentId) where.departmentId = departmentId;

      const { teams } = await TeamModel.findMany(where);

      const statistics = {
        total: teams.length,
        active: teams.filter(team => team.isActive).length,
        inactive: teams.filter(team => !team.isActive).length,
        averageEmployeesPerTeam: 0,
        teamsWithEmployees: 0,
        byDepartment: {} as Record<string, number>,
      };

      // Calculate employee statistics
      let totalEmployees = 0;
      let teamsWithEmployeesCount = 0;

      for (const team of teams) {
        const employeeCount = await TeamModel.getEmployeeCount(team.id);
        totalEmployees += employeeCount;
        if (employeeCount > 0) {
          teamsWithEmployeesCount++;
        }

        // Count by department
        if (!statistics.byDepartment[team.departmentId]) {
          statistics.byDepartment[team.departmentId] = 0;
        }
        statistics.byDepartment[team.departmentId]++;
      }

      statistics.averageEmployeesPerTeam = teams.length > 0 ? Math.round(totalEmployees / teams.length) : 0;
      statistics.teamsWithEmployees = teamsWithEmployeesCount;

      return statistics;
    } catch (error) {
      throw error;
    }
  }

  static async getTeamWithEmployees(teamId: string, filters: {
    page?: number;
    limit?: number;
    isActive?: boolean;
  } = {}) {
    try {
      const team = await TeamModel.findById(teamId);
      if (!team) {
        throw new Error(ErrorCodes.TEAM_NOT_FOUND);
      }

      const { employees, total } = await TeamModel.getEmployees(teamId, filters);

      return {
        team,
        employees,
        pagination: {
          page: filters.page || 1,
          limit: filters.limit || 10,
          total,
          totalPages: Math.ceil(total / (filters.limit || 10)),
        },
      };
    } catch (error) {
      throw error;
    }
  }

  static async moveTeamToDepartment(teamId: string, newDepartmentId: string) {
    try {
      const team = await TeamModel.findById(teamId);
      if (!team) {
        throw new Error(ErrorCodes.TEAM_NOT_FOUND);
      }

      // Validate new department
      const newDepartment = await DepartmentModel.findById(newDepartmentId);
      if (!newDepartment) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      if (!newDepartment.isActive) {
        throw new Error('Cannot move team to inactive department');
      }

      // Check if team name already exists in new department
      const existingInNewDept = await TeamModel.findByNameAndDepartment(team.name, newDepartmentId);
      if (existingInNewDept && existingInNewDept.id !== teamId) {
        throw new Error(ErrorCodes.TEAM_EXISTS);
      }

      // Move team
      const updatedTeam = await TeamModel.update(teamId, { departmentId: newDepartmentId });

      return updatedTeam;
    } catch (error) {
      throw error;
    }
  }

  // Validation helper
  static validateTeamName(name: string): { isValid: boolean; error?: string } {
    if (!name || name.trim().length < 1) {
      return { isValid: false, error: 'Team name is required' };
    }

    if (name.trim().length > 100) {
      return { isValid: false, error: 'Team name too long (max 100 characters)' };
    }

    // Basic validation for allowed characters
    const allowedPattern = /^[a-zA-Z0-9\s&()-]+$/;
    if (!allowedPattern.test(name.trim())) {
      return { isValid: false, error: 'Team name contains invalid characters' };
    }

    return { isValid: true };
  }
}