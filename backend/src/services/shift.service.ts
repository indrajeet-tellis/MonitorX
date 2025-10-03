import { Shift } from '@prisma/client';
import { ShiftModel } from '../models/shift.model';
import { ErrorCodes } from '../types';

export class ShiftService {
  static async createShift(name: string, config: {
    startTime: string;
    endTime: string;
    breakDuration?: number;
    workDays?: number[];
    isFlexible?: boolean;
  }) {
    try {
      // Validate shift name
      if (!name || name.trim().length < 1) {
        throw new Error('Shift name is required');
      }

      if (name.trim().length > 100) {
        throw new Error('Shift name too long (max 100 characters)');
      }

      // Validate shift configuration
      this.validateShiftConfig(config);

      // Check if shift already exists
      const existingShift = await ShiftModel.findByName(name.trim());
      if (existingShift) {
        throw new Error(ErrorCodes.SHIFT_EXISTS);
      }

      // Create shift
      const shift = await ShiftModel.create({
        name: name.trim(),
        startTime: config.startTime,
        endTime: config.endTime,
        breakDuration: config.breakDuration || 0,
        workDays: config.workDays || [1, 2, 3, 4, 5], // Monday-Friday by default
        isFlexible: config.isFlexible || false,
      });

      return shift;
    } catch (error) {
      throw error;
    }
  }

  static async getShiftById(id: string) {
    try {
      const shift = await ShiftModel.findById(id);
      if (!shift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }
      return shift;
    } catch (error) {
      throw error;
    }
  }

  static async getShifts(filters: {
    page?: number;
    limit?: number;
    search?: string;
    isActive?: boolean;
  } = {}) {
    try {
      const { shifts, total } = await ShiftModel.findMany(filters);

      return {
        shifts,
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

  static async updateShift(id: string, updateData: {
    name?: string;
    startTime?: string;
    endTime?: string;
    breakDuration?: number;
    workDays?: number[];
    isFlexible?: boolean;
    isActive?: boolean;
  }) {
    try {
      // Find existing shift
      const existingShift = await ShiftModel.findById(id);
      if (!existingShift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }

      // Validate new name if provided
      if (updateData.name) {
        if (!updateData.name || updateData.name.trim().length < 1) {
          throw new Error('Shift name is required');
        }

        if (updateData.name.trim().length > 100) {
          throw new Error('Shift name too long (max 100 characters)');
        }

        // Check if name already exists (excluding current shift)
        const existingByName = await ShiftModel.findByName(updateData.name.trim());
        if (existingByName && existingByName.id !== id) {
          throw new Error(ErrorCodes.SHIFT_EXISTS);
        }

        updateData.name = updateData.name.trim();
      }

      // Validate shift configuration if provided
      if (updateData.startTime || updateData.endTime || updateData.workDays !== undefined) {
        const configToValidate = {
          startTime: updateData.startTime || existingShift.startTime,
          endTime: updateData.endTime || existingShift.endTime,
          workDays: updateData.workDays !== undefined ? updateData.workDays : existingShift.workDays,
        };
        this.validateShiftConfig(configToValidate);
      }

      // Validate break duration if provided
      if (updateData.breakDuration !== undefined && updateData.breakDuration < 0) {
        throw new Error('Break duration cannot be negative');
      }

      // Update shift
      const updatedShift = await ShiftModel.update(id, updateData);

      return updatedShift;
    } catch (error) {
      throw error;
    }
  }

  static async deleteShift(id: string) {
    try {
      const shift = await ShiftModel.findById(id);
      if (!shift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }

      // Check if shift has employees
      const hasEmployees = await ShiftModel.hasEmployees(id);
      if (hasEmployees) {
        throw new Error('Cannot delete shift with associated employees');
      }

      // Delete shift
      await ShiftModel.delete(id);

      return { success: true, message: 'Shift deleted successfully' };
    } catch (error) {
      throw error;
    }
  }

  static async deactivateShift(id: string) {
    try {
      const shift = await ShiftModel.findById(id);
      if (!shift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }

      // Deactivate shift
      const deactivatedShift = await ShiftModel.update(id, { isActive: false });

      return deactivatedShift;
    } catch (error) {
      throw error;
    }
  }

  static async activateShift(id: string) {
    try {
      const shift = await ShiftModel.findById(id);
      if (!shift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }

      // Activate shift
      const activatedShift = await ShiftModel.update(id, { isActive: true });

      return activatedShift;
    } catch (error) {
      throw error;
    }
  }

  static async searchShifts(query: string, filters: {
    limit?: number;
    isActive?: boolean;
  } = {}) {
    try {
      const { shifts } = await ShiftModel.findMany({
        search: query,
        limit: filters.limit || 20,
        isActive: filters.isActive,
      });

      return shifts;
    } catch (error) {
      throw error;
    }
  }

  static async getShiftStatistics() {
    try {
      const { shifts } = await ShiftModel.findMany();

      const statistics = {
        total: shifts.length,
        active: shifts.filter(shift => shift.isActive).length,
        inactive: shifts.filter(shift => !shift.isActive).length,
        averageEmployeesPerShift: 0,
        shiftsWithEmployees: 0,
        flexibleShifts: shifts.filter(shift => shift.isFlexible).length,
        averageWorkHours: 0,
      };

      // Calculate employee statistics and work hours
      let totalEmployees = 0;
      let shiftsWithEmployeesCount = 0;
      let totalWorkHours = 0;

      for (const shift of shifts) {
        const employeeCount = await ShiftModel.getEmployeeCount(shift.id);
        totalEmployees += employeeCount;
        if (employeeCount > 0) {
          shiftsWithEmployeesCount++;
        }

        // Calculate work hours for this shift
        const workHours = this.calculateWorkHours(shift.startTime, shift.endTime, shift.breakDuration || 0);
        totalWorkHours += workHours * employeeCount;
      }

      statistics.averageEmployeesPerShift = shifts.length > 0 ? Math.round(totalEmployees / shifts.length) : 0;
      statistics.shiftsWithEmployees = shiftsWithEmployeesCount;
      statistics.averageWorkHours = totalEmployees > 0 ? Math.round(totalWorkHours / totalEmployees) : 0;

      return statistics;
    } catch (error) {
      throw error;
    }
  }

  static async getShiftWithEmployees(shiftId: string, filters: {
    page?: number;
    limit?: number;
    isActive?: boolean;
  } = {}) {
    try {
      const shift = await ShiftModel.findById(shiftId);
      if (!shift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }

      const { employees, total } = await ShiftModel.getEmployees(shiftId, filters);

      return {
        shift,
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

  static async getActiveShiftsForNow() {
    try {
      const now = new Date();
      const currentDay = now.getDay();
      const currentTime = now.toTimeString().slice(0, 5); // HH:MM format

      const activeShifts = await ShiftModel.findActiveShiftsForTime(currentDay, currentTime);

      return activeShifts;
    } catch (error) {
      throw error;
    }
  }

  static async assignEmployeesToShift(shiftId: string, employeeIds: string[]) {
    try {
      const shift = await ShiftModel.findById(shiftId);
      if (!shift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }

      if (!shift.isActive) {
        throw new Error('Cannot assign employees to inactive shift');
      }

      const results = [];
      for (const employeeId of employeeIds) {
        try {
          await ShiftModel.assignEmployeeToShift(employeeId, shiftId);
          results.push({ employeeId, success: true });
        } catch (error) {
          results.push({
            employeeId,
            success: false,
            error: error instanceof Error ? error.message : 'Assignment failed'
          });
        }
      }

      return results;
    } catch (error) {
      throw error;
    }
  }

  static async removeEmployeesFromShift(shiftId: string, employeeIds: string[]) {
    try {
      const shift = await ShiftModel.findById(shiftId);
      if (!shift) {
        throw new Error(ErrorCodes.SHIFT_NOT_FOUND);
      }

      const results = [];
      for (const employeeId of employeeIds) {
        try {
          await ShiftModel.removeEmployeeFromShift(employeeId);
          results.push({ employeeId, success: true });
        } catch (error) {
          results.push({
            employeeId,
            success: false,
            error: error instanceof Error ? error.message : 'Removal failed'
          });
        }
      }

      return results;
    } catch (error) {
      throw error;
    }
  }

  // Helper methods
  private static validateShiftConfig(config: {
    startTime: string;
    endTime: string;
    workDays?: number[];
  }): void {
    // Validate time format (HH:MM)
    const timeRegex = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timeRegex.test(config.startTime)) {
      throw new Error('Invalid start time format. Use HH:MM format.');
    }

    if (!timeRegex.test(config.endTime)) {
      throw new Error('Invalid end time format. Use HH:MM format.');
    }

    // Validate work days
    if (config.workDays) {
      if (!Array.isArray(config.workDays) || config.workDays.length === 0) {
        throw new Error('Work days must be a non-empty array');
      }

      const validDays = [0, 1, 2, 3, 4, 5, 6]; // Sunday-Saturday
      for (const day of config.workDays) {
        if (!validDays.includes(day)) {
          throw new Error(`Invalid work day: ${day}. Must be 0-6 (Sunday-Saturday)`);
        }
      }
    }
  }

  private static calculateWorkHours(startTime: string, endTime: string, breakDuration: number): number {
    const [startHour, startMinute] = startTime.split(':').map(Number);
    const [endHour, endMinute] = endTime.split(':').map(Number);

    let startMinutes = startHour * 60 + startMinute;
    let endMinutes = endHour * 60 + endMinute;

    // Handle overnight shifts
    if (endMinutes < startMinutes) {
      endMinutes += 24 * 60; // Add 24 hours
    }

    let workMinutes = endMinutes - startMinutes;
    workMinutes -= breakDuration; // Subtract break time

    return Math.max(0, workMinutes / 60); // Convert to hours, ensure non-negative
  }

  static isCurrentlyActive(shift: Shift): boolean {
    const now = new Date();
    const currentDay = now.getDay();
    const currentTime = now.toTimeString().slice(0, 5);

    // Check if today is a work day
    if (!shift.workDays.includes(currentDay)) {
      return false;
    }

    // Check if current time is within shift hours
    const [currentHour, currentMinute] = currentTime.split(':').map(Number);
    const currentMinutes = currentHour * 60 + currentMinute;

    const [startHour, startMinute] = shift.startTime.split(':').map(Number);
    const [endHour, endMinute] = shift.endTime.split(':').map(Number);

    let startMinutes = startHour * 60 + startMinute;
    let endMinutes = endHour * 60 + endMinute;

    // Handle overnight shifts
    if (endMinutes < startMinutes) {
      return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
    }

    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  }

  static getNextShiftTime(shift: Shift): Date | null {
    const now = new Date();
    const currentDay = now.getDay();
    const currentTime = now.toTimeString().slice(0, 5);

    // Sort work days to find next occurrence
    const sortedWorkDays = [...shift.workDays].sort((a, b) => a - b);

    for (let i = 0; i < 7; i++) {
      const checkDay = (currentDay + i) % 7;

      if (shift.workDays.includes(checkDay)) {
        const shiftDate = new Date(now);
        shiftDate.setDate(now.getDate() + i);

        const [startHour, startMinute] = shift.startTime.split(':').map(Number);
        shiftDate.setHours(startHour, startMinute, 0, 0);

        if (i === 0) {
          // Check if shift time has passed for today
          const [currentHour, currentMinute] = currentTime.split(':').map(Number);
          const currentMinutes = currentHour * 60 + currentMinute;
          const shiftMinutes = startHour * 60 + startMinute;

          if (currentMinutes < shiftMinutes) {
            return shiftDate;
          }
        } else {
          return shiftDate;
        }
      }
    }

    return null;
  }

  // Validation helper
  static validateShiftName(name: string): { isValid: boolean; error?: string } {
    if (!name || name.trim().length < 1) {
      return { isValid: false, error: 'Shift name is required' };
    }

    if (name.trim().length > 100) {
      return { isValid: false, error: 'Shift name too long (max 100 characters)' };
    }

    // Basic validation for allowed characters
    const allowedPattern = /^[a-zA-Z0-9\s&()-]+$/;
    if (!allowedPattern.test(name.trim())) {
      return { isValid: false, error: 'Shift name contains invalid characters' };
    }

    return { isValid: true };
  }
}