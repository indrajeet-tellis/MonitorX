import { Department } from '@prisma/client';
import { DepartmentModel } from '../models/department.model';
import { ErrorCodes } from '../types';

export class DepartmentService {
  static async createDepartment(name: string) {
    try {
      // Validate department name
      if (!name || name.trim().length < 1) {
        throw new Error('Department name is required');
      }

      if (name.trim().length > 100) {
        throw new Error('Department name too long (max 100 characters)');
      }

      // Check if department already exists
      const existingDepartment = await DepartmentModel.findByName(name.trim());
      if (existingDepartment) {
        throw new Error(ErrorCodes.DEPARTMENT_EXISTS);
      }

      // Create department
      const department = await DepartmentModel.create({
        name: name.trim(),
      });

      return department;
    } catch (error) {
      throw error;
    }
  }

  static async getDepartmentById(id: string) {
    try {
      const department = await DepartmentModel.findById(id);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }
      return department;
    } catch (error) {
      throw error;
    }
  }

  static async getDepartments(filters: {
    page?: number;
    limit?: number;
    search?: string;
    isActive?: boolean;
  } = {}) {
    try {
      const { departments, total } = await DepartmentModel.findMany(filters);

      return {
        departments,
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

  static async updateDepartment(id: string, updateData: { name?: string; isActive?: boolean }) {
    try {
      // Find existing department
      const existingDepartment = await DepartmentModel.findById(id);
      if (!existingDepartment) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      // Validate new name if provided
      if (updateData.name) {
        if (!updateData.name || updateData.name.trim().length < 1) {
          throw new Error('Department name is required');
        }

        if (updateData.name.trim().length > 100) {
          throw new Error('Department name too long (max 100 characters)');
        }

        // Check if name already exists (excluding current department)
        const existingByName = await DepartmentModel.findByName(updateData.name.trim());
        if (existingByName && existingByName.id !== id) {
          throw new Error(ErrorCodes.DEPARTMENT_EXISTS);
        }

        updateData.name = updateData.name.trim();
      }

      // Update department
      const updatedDepartment = await DepartmentModel.update(id, updateData);

      return updatedDepartment;
    } catch (error) {
      throw error;
    }
  }

  static async deleteDepartment(id: string) {
    try {
      const department = await DepartmentModel.findById(id);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      // Check if department has employees
      const hasEmployees = await DepartmentModel.hasEmployees(id);
      if (hasEmployees) {
        throw new Error('Cannot delete department with associated employees');
      }

      // Check if department has teams
      const hasTeams = await DepartmentModel.hasTeams(id);
      if (hasTeams) {
        throw new Error('Cannot delete department with associated teams');
      }

      // Delete department
      await DepartmentModel.delete(id);

      return { success: true, message: 'Department deleted successfully' };
    } catch (error) {
      throw error;
    }
  }

  static async deactivateDepartment(id: string) {
    try {
      const department = await DepartmentModel.findById(id);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      // Deactivate department
      const deactivatedDepartment = await DepartmentModel.update(id, { isActive: false });

      return deactivatedDepartment;
    } catch (error) {
      throw error;
    }
  }

  static async activateDepartment(id: string) {
    try {
      const department = await DepartmentModel.findById(id);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      // Activate department
      const activatedDepartment = await DepartmentModel.update(id, { isActive: true });

      return activatedDepartment;
    } catch (error) {
      throw error;
    }
  }

  static async searchDepartments(query: string, filters: {
    limit?: number;
    isActive?: boolean;
  } = {}) {
    try {
      const { departments } = await DepartmentModel.findMany({
        search: query,
        limit: filters.limit || 20,
        isActive: filters.isActive,
      });

      return departments;
    } catch (error) {
      throw error;
    }
  }

  static async getDepartmentStatistics() {
    try {
      const { departments } = await DepartmentModel.findMany();

      const statistics = {
        total: departments.length,
        active: departments.filter(dept => dept.isActive).length,
        inactive: departments.filter(dept => !dept.isActive).length,
        averageEmployeesPerDepartment: 0,
        departmentsWithEmployees: 0,
      };

      // Calculate employee statistics
      let totalEmployees = 0;
      let departmentsWithEmployeesCount = 0;

      for (const department of departments) {
        const employeeCount = await DepartmentModel.getEmployeeCount(department.id);
        totalEmployees += employeeCount;
        if (employeeCount > 0) {
          departmentsWithEmployeesCount++;
        }
      }

      statistics.averageEmployeesPerDepartment = departments.length > 0 ? Math.round(totalEmployees / departments.length) : 0;
      statistics.departmentsWithEmployees = departmentsWithEmployeesCount;

      return statistics;
    } catch (error) {
      throw error;
    }
  }

  static async getDepartmentWithTeams(departmentId: string) {
    try {
      const department = await DepartmentModel.findByIdWithTeams(departmentId);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      return department;
    } catch (error) {
      throw error;
    }
  }

  static async getDepartmentWithEmployees(departmentId: string, filters: {
    page?: number;
    limit?: number;
    isActive?: boolean;
  } = {}) {
    try {
      const department = await DepartmentModel.findById(departmentId);
      if (!department) {
        throw new Error(ErrorCodes.DEPARTMENT_NOT_FOUND);
      }

      const { employees, total } = await DepartmentModel.getEmployees(departmentId, filters);

      return {
        department,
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

  // Validation helper
  static validateDepartmentName(name: string): { isValid: boolean; error?: string } {
    if (!name || name.trim().length < 1) {
      return { isValid: false, error: 'Department name is required' };
    }

    if (name.trim().length > 100) {
      return { isValid: false, error: 'Department name too long (max 100 characters)' };
    }

    // Basic validation for allowed characters
    const allowedPattern = /^[a-zA-Z0-9\s&()-]+$/;
    if (!allowedPattern.test(name.trim())) {
      return { isValid: false, error: 'Department name contains invalid characters' };
    }

    return { isValid: true };
  }
}