import { Employee } from '@prisma/client';
import { EmployeeModel } from '../models/employee.model';

export interface EmailTemplate {
  subject: string;
  htmlBody: string;
  textBody: string;
}

export interface EmailOptions {
  to: string;
  cc?: string[];
  bcc?: string[];
  attachments?: Array<{
    filename: string;
    path: string;
    contentType?: string;
  }>;
}

export class EmailService {
  // In a real implementation, you would integrate with an email service like
  // SendGrid, AWS SES, Mailgun, or Nodemailer with SMTP

  private static readonly FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@monitorx.com';
  private static readonly FROM_NAME = process.env.FROM_NAME || 'MonitorX System';
  private static readonly BASE_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

  /**
   * Send welcome email to new employee
   */
  static async sendWelcomeEmail(employee: Employee, temporaryPassword?: string): Promise<void> {
    try {
      const template = this.generateWelcomeEmailTemplate(employee, temporaryPassword);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send welcome email:', error);
      throw error;
    }
  }

  /**
   * Send employee deactivation email
   */
  static async sendDeactivationEmail(employee: Employee, reason?: string): Promise<void> {
    try {
      const template = this.generateDeactivationEmailTemplate(employee, reason);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send deactivation email:', error);
      throw error;
    }
  }

  /**
   * Send password reset email
   */
  static async sendPasswordResetEmail(employee: Employee, resetToken: string): Promise<void> {
    try {
      const resetLink = `${this.BASE_URL}/reset-password?token=${resetToken}`;
      const template = this.generatePasswordResetEmailTemplate(employee, resetLink);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send password reset email:', error);
      throw error;
    }
  }

  /**
   * Send email verification email
   */
  static async sendEmailVerificationEmail(employee: Employee, verificationToken: string): Promise<void> {
    try {
      const verificationLink = `${this.BASE_URL}/verify-email?token=${verificationToken}`;
      const template = this.generateEmailVerificationTemplate(employee, verificationLink);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send email verification:', error);
      throw error;
    }
  }

  /**
   * Send probation status update email
   */
  static async sendProbationUpdateEmail(employee: Employee, newStatus: string): Promise<void> {
    try {
      const template = this.generateProbationUpdateEmailTemplate(employee, newStatus);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send probation update email:', error);
      throw error;
    }
  }

  /**
   * Send team assignment notification
   */
  static async sendTeamAssignmentEmail(employee: Employee, teamName: string, departmentName: string): Promise<void> {
    try {
      const template = this.generateTeamAssignmentEmailTemplate(employee, teamName, departmentName);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send team assignment email:', error);
      throw error;
    }
  }

  /**
   * Send shift assignment notification
   */
  static async sendShiftAssignmentEmail(employee: Employee, shiftName: string): Promise<void> {
    try {
      const template = this.generateShiftAssignmentEmailTemplate(employee, shiftName);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send shift assignment email:', error);
      throw error;
    }
  }

  /**
   * Send profile completion reminder
   */
  static async sendProfileCompletionReminder(employee: Employee, completionPercentage: number): Promise<void> {
    try {
      const template = this.generateProfileCompletionReminderTemplate(employee, completionPercentage);
      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send profile completion reminder:', error);
      throw error;
    }
  }

  /**
   * Send custom notification
   */
  static async sendCustomEmail(employeeId: string, subject: string, content: string): Promise<void> {
    try {
      const employee = await EmployeeModel.findById(employeeId);
      if (!employee) {
        throw new Error('Employee not found');
      }

      const template: EmailTemplate = {
        subject,
        htmlBody: this.generateCustomEmailHTML(subject, content),
        textBody: content,
      };

      await this.sendEmail({
        to: employee.email,
      }, template);
    } catch (error) {
      console.error('Failed to send custom email:', error);
      throw error;
    }
  }

  /**
   * Send bulk emails to multiple employees
   */
  static async sendBulkEmails(employeeIds: string[], subject: string, content: string): Promise<{
    success: number;
    failed: number;
    errors: string[];
  }> {
    const results = {
      success: 0,
      failed: 0,
      errors: [] as string[],
    };

    for (const employeeId of employeeIds) {
      try {
        await this.sendCustomEmail(employeeId, subject, content);
        results.success++;
      } catch (error) {
        results.failed++;
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        results.errors.push(`Employee ${employeeId}: ${errorMessage}`);
      }
    }

    return results;
  }

  // Private helper methods for email templates

  private static async sendEmail(options: EmailOptions, template: EmailTemplate): Promise<void> {
    // In a real implementation, you would use an email service
    // For now, we'll just log the email details

    console.log('=== EMAIL SENT ===');
    console.log('From:', `${this.FROM_NAME} <${this.FROM_EMAIL}>`);
    console.log('To:', options.to);
    if (options.cc) console.log('CC:', options.cc.join(', '));
    if (options.bcc) console.log('BCC:', options.bcc.join(', '));
    console.log('Subject:', template.subject);
    console.log('Body:', template.textBody);
    console.log('================');

    // Example with Nodemailer (if you want to implement it):
    /*
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransporter({
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT,
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: `${this.FROM_NAME} <${this.FROM_EMAIL}>`,
      to: options.to,
      cc: options.cc?.join(', '),
      bcc: options.bcc?.join(', '),
      subject: template.subject,
      text: template.textBody,
      html: template.htmlBody,
      attachments: options.attachments,
    });
    */
  }

  private static generateWelcomeEmailTemplate(employee: Employee, temporaryPassword?: string): EmailTemplate {
    const loginUrl = `${this.BASE_URL}/login`;

    return {
      subject: 'Welcome to MonitorX - Your Account is Ready!',
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #4f46e5; color: white; padding: 20px; text-align: center;">
            <h1>Welcome to MonitorX!</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>We're excited to welcome you to the MonitorX team! Your account has been successfully created.</p>

            <div style="background-color: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3>Your Account Details:</h3>
              <p><strong>Email:</strong> ${employee.email}</p>
              <p><strong>Role:</strong> ${employee.role}</p>
              <p><strong>Department:</strong> ${employee.department?.name || 'Not assigned'}</p>
              <p><strong>Team:</strong> ${employee.team?.name || 'Not assigned'}</p>
              ${temporaryPassword ? `<p><strong>Temporary Password:</strong> ${temporaryPassword}</p>` : ''}
            </div>

            <div style="text-align: center; margin: 30px 0;">
              <a href="${loginUrl}" style="background-color: #4f46e5; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; display: inline-block;">
                Login to Your Account
              </a>
            </div>

            <p><strong>Important:</strong> Please complete your profile as soon as possible and update your password if you received a temporary one.</p>

            <p>If you have any questions, please contact your manager or the HR department.</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Welcome to MonitorX!

        Dear ${employee.firstName} ${employee.lastName},

        We're excited to welcome you to the MonitorX team! Your account has been successfully created.

        Your Account Details:
        Email: ${employee.email}
        Role: ${employee.role}
        Department: ${employee.department?.name || 'Not assigned'}
        Team: ${employee.team?.name || 'Not assigned'}
        ${temporaryPassword ? `Temporary Password: ${temporaryPassword}` : ''}

        Please login at: ${loginUrl}

        Important: Please complete your profile as soon as possible and update your password if you received a temporary one.

        If you have any questions, please contact your manager or the HR department.

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generateDeactivationEmailTemplate(employee: Employee, reason?: string): EmailTemplate {
    return {
      subject: 'Your MonitorX Account Has Been Deactivated',
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #dc2626; color: white; padding: 20px; text-align: center;">
            <h1>Account Deactivation Notice</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>Your MonitorX account has been deactivated.</p>

            ${reason ? `
            <div style="background-color: #fef3c7; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <h3>Reason:</h3>
              <p>${reason}</p>
            </div>
            ` : ''}

            <p><strong>What this means:</strong></p>
            <ul>
              <li>You will no longer be able to access your MonitorX account</li>
              <li>Your attendance tracking and task management will be disabled</li>
              <li>Your data will be retained according to company policy</li>
            </ul>

            <p>If you believe this is an error or have questions about this deactivation, please contact HR immediately.</p>

            <p>Thank you for your contributions to MonitorX.</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Account Deactivation Notice

        Dear ${employee.firstName} ${employee.lastName},

        Your MonitorX account has been deactivated.

        ${reason ? `Reason: ${reason}` : ''}

        What this means:
        - You will no longer be able to access your MonitorX account
        - Your attendance tracking and task management will be disabled
        - Your data will be retained according to company policy

        If you believe this is an error or have questions about this deactivation, please contact HR immediately.

        Thank you for your contributions to MonitorX.

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generatePasswordResetEmailTemplate(employee: Employee, resetLink: string): EmailTemplate {
    return {
      subject: 'Reset Your MonitorX Password',
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #4f46e5; color: white; padding: 20px; text-align: center;">
            <h1>Password Reset Request</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>We received a request to reset your MonitorX password.</p>

            <div style="text-align: center; margin: 30px 0;">
              <a href="${resetLink}" style="background-color: #4f46e5; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; display: inline-block;">
                Reset Password
              </a>
            </div>

            <p><strong>Important:</strong></p>
            <ul>
              <li>This link will expire in 1 hour</li>
              <li>If you didn't request this password reset, please ignore this email</li>
              <li>For security reasons, please don't share this link with anyone</li>
            </ul>

            <p>If the button doesn't work, you can copy and paste this link into your browser:</p>
            <p style="word-break: break-all; background-color: #e5e7eb; padding: 10px; border-radius: 4px;">${resetLink}</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Password Reset Request

        Dear ${employee.firstName} ${employee.lastName},

        We received a request to reset your MonitorX password.

        Please reset your password using this link: ${resetLink}

        Important:
        - This link will expire in 1 hour
        - If you didn't request this password reset, please ignore this email
        - For security reasons, please don't share this link with anyone

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generateEmailVerificationTemplate(employee: Employee, verificationLink: string): EmailTemplate {
    return {
      subject: 'Verify Your MonitorX Email Address',
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #4f46e5; color: white; padding: 20px; text-align: center;">
            <h1>Email Verification</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>Please verify your email address to complete your MonitorX account setup.</p>

            <div style="text-align: center; margin: 30px 0;">
              <a href="${verificationLink}" style="background-color: #4f46e5; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; display: inline-block;">
                Verify Email Address
              </a>
            </div>

            <p>If the button doesn't work, you can copy and paste this link into your browser:</p>
            <p style="word-break: break-all; background-color: #e5e7eb; padding: 10px; border-radius: 4px;">${verificationLink}</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Email Verification

        Dear ${employee.firstName} ${employee.lastName},

        Please verify your email address to complete your MonitorX account setup.

        Verification link: ${verificationLink}

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generateProbationUpdateEmailTemplate(employee: Employee, newStatus: string): EmailTemplate {
    const getStatusColor = (status: string) => {
      switch (status) {
        case 'CONFIRMED': return '#10b981';
        case 'EXTENDED': return '#f59e0b';
        default: return '#6b7280';
      }
    };

    const getStatusMessage = (status: string) => {
      switch (status) {
        case 'CONFIRMED': return 'Congratulations! Your probation has been successfully completed.';
        case 'EXTENDED': return 'Your probation period has been extended.';
        default: return 'Your probation status has been updated.';
      }
    };

    return {
      subject: `Probation Status Update - ${newStatus}`,
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: ${getStatusColor(newStatus)}; color: white; padding: 20px; text-align: center;">
            <h1>Probation Status Update</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>${getStatusMessage(newStatus)}</p>

            <div style="background-color: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3>New Status: ${newStatus}</h3>
              <p>Your employment status has been updated in our system.</p>
            </div>

            <p>If you have any questions about this update, please contact your manager or HR.</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Probation Status Update

        Dear ${employee.firstName} ${employee.lastName},

        ${getStatusMessage(newStatus)}

        New Status: ${newStatus}

        Your employment status has been updated in our system.

        If you have any questions about this update, please contact your manager or HR.

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generateTeamAssignmentEmailTemplate(employee: Employee, teamName: string, departmentName: string): EmailTemplate {
    return {
      subject: `Team Assignment - ${teamName}`,
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #4f46e5; color: white; padding: 20px; text-align: center;">
            <h1>Team Assignment</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>You have been assigned to a new team.</p>

            <div style="background-color: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3>Your New Team:</h3>
              <p><strong>Team:</strong> ${teamName}</p>
              <p><strong>Department:</strong> ${departmentName}</p>
            </div>

            <p>Please login to your account to review your updated team information.</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Team Assignment

        Dear ${employee.firstName} ${employee.lastName},

        You have been assigned to a new team.

        Your New Team:
        Team: ${teamName}
        Department: ${departmentName}

        Please login to your account to review your updated team information.

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generateShiftAssignmentEmailTemplate(employee: Employee, shiftName: string): EmailTemplate {
    return {
      subject: `Shift Assignment - ${shiftName}`,
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #4f46e5; color: white; padding: 20px; text-align: center;">
            <h1>Shift Assignment</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>Your work shift has been updated.</p>

            <div style="background-color: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3>Your New Shift:</h3>
              <p><strong>Shift:</strong> ${shiftName}</p>
            </div>

            <p>Please review your new shift schedule and ensure you can meet the requirements.</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Shift Assignment

        Dear ${employee.firstName} ${employee.lastName},

        Your work shift has been updated.

        Your New Shift:
        Shift: ${shiftName}

        Please review your new shift schedule and ensure you can meet the requirements.

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generateProfileCompletionReminderTemplate(employee: Employee, completionPercentage: number): EmailTemplate {
    const getColor = (percentage: number) => {
      if (percentage >= 80) return '#10b981';
      if (percentage >= 50) return '#f59e0b';
      return '#ef4444';
    };

    return {
      subject: 'Complete Your MonitorX Profile',
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: ${getColor(completionPercentage)}; color: white; padding: 20px; text-align: center;">
            <h1>Profile Completion Reminder</h1>
          </div>
          <div style="padding: 30px 20px; background-color: #f9fafb;">
            <p>Dear ${employee.firstName} ${employee.lastName},</p>
            <p>Your MonitorX profile is ${completionPercentage}% complete. Please complete your profile to ensure we have all your necessary information.</p>

            <div style="background-color: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3>Profile Completion: ${completionPercentage}%</h3>
              <div style="background-color: #e5e7eb; border-radius: 4px; overflow: hidden; height: 20px;">
                <div style="background-color: ${getColor(completionPercentage)}; height: 100%; width: ${completionPercentage}%;"></div>
              </div>
            </div>

            <div style="text-align: center; margin: 30px 0;">
              <a href="${this.BASE_URL}/profile" style="background-color: #4f46e5; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; display: inline-block;">
                Complete Your Profile
              </a>
            </div>

            <p>Having a complete profile helps us provide you with better service and ensures all your records are up to date.</p>

            <p>Best regards,<br>The MonitorX Team</p>
          </div>
          <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
            <p>This is an automated message. Please do not reply to this email.</p>
          </div>
        </div>
      `,
      textBody: `
        Profile Completion Reminder

        Dear ${employee.firstName} ${employee.lastName},

        Your MonitorX profile is ${completionPercentage}% complete. Please complete your profile to ensure we have all your necessary information.

        Having a complete profile helps us provide you with better service and ensures all your records are up to date.

        Complete your profile at: ${this.BASE_URL}/profile

        Best regards,
        The MonitorX Team
      `,
    };
  }

  private static generateCustomEmailHTML(subject: string, content: string): string {
    return `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background-color: #4f46e5; color: white; padding: 20px; text-align: center;">
          <h1>${subject}</h1>
        </div>
        <div style="padding: 30px 20px; background-color: #f9fafb;">
          <div style="background-color: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p>${content.replace(/\n/g, '<br>')}</p>
          </div>
          <p>Best regards,<br>The MonitorX Team</p>
        </div>
        <div style="background-color: #e5e7eb; padding: 15px; text-align: center; font-size: 12px; color: #6b7280;">
          <p>This is an automated message. Please do not reply to this email.</p>
        </div>
      </div>
    `;
  }
}