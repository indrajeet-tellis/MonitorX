export interface FileUpload {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
  thumbnailUrl?: string;
  uploadedBy: string;
  entityType: 'task' | 'comment' | 'project' | 'user';
  entityId: string;
  metadata: Record<string, any>;
  uploadedAt: Date;
  expiresAt?: Date;
  isPublic: boolean;
  downloadCount: number;
  lastAccessed?: Date;
}

export interface UploadResult {
  file: FileUpload;
  success: boolean;
  error?: string;
}

export interface FileFilter {
  entityType?: string;
  entityId?: string;
  uploadedBy?: string;
  mimeType?: string[];
  dateRange?: {
    start: Date;
    end: Date;
  };
  search?: string;
  limit?: number;
  offset?: number;
}

export class FileService {
  private static instance: FileService;
  private files = new Map<string, FileUpload>();
  private maxFileSize = 100 * 1024 * 1024; // 100MB
  private allowedMimeTypes = [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv',
    'application/zip',
    'application/x-zip-compressed',
    'video/mp4',
    'video/mpeg',
    'video/quicktime',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
  ];

  private constructor() {
    this.setupCleanupInterval();
  }

  public static getInstance(): FileService {
    if (!FileService.instance) {
      FileService.instance = new FileService();
    }
    return FileService.instance;
  }

  /**
   * Upload file (simulated - in production would use Cloudinary/AWS S3)
   */
  async uploadFile(data: {
    file: Buffer | string;
    originalName: string;
    mimeType: string;
    size: number;
    uploadedBy: string;
    entityType: 'task' | 'comment' | 'project' | 'user';
    entityId: string;
    isPublic?: boolean;
    metadata?: Record<string, any>;
  }): Promise<UploadResult> {
    try {
      // Validate file
      const validation = this.validateFile(data);
      if (!validation.valid) {
        return {
          success: false,
          error: validation.error,
          file: null as any,
        };
      }

      // Generate filename and URL
      const filename = this.generateFilename(data.originalName, data.mimeType);
      const url = this.generateFileUrl(filename);

      // Create file record
      const fileUpload: FileUpload = {
        id: this.generateFileId(),
        filename,
        originalName: data.originalName,
        mimeType: data.mimeType,
        size: data.size,
        url,
        uploadedBy: data.uploadedBy,
        entityType: data.entityType,
        entityId: data.entityId,
        metadata: data.metadata || {},
        uploadedAt: new Date(),
        isPublic: data.isPublic || false,
        downloadCount: 0,
      };

      // Generate thumbnail for images
      if (this.isImage(data.mimeType)) {
        fileUpload.thumbnailUrl = this.generateThumbnailUrl(filename);
      }

      this.files.set(fileUpload.id, fileUpload);

      // In production, this would upload to cloud storage
      console.log(`File uploaded: ${fileUpload.originalName} (${this.formatFileSize(data.size)})`);

      return {
        success: true,
        file: fileUpload,
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Upload failed',
        file: null as any,
      };
    }
  }

  /**
   * Upload multiple files
   */
  async uploadMultipleFiles(data: Array<{
    file: Buffer | string;
    originalName: string;
    mimeType: string;
    size: number;
    uploadedBy: string;
    entityType: 'task' | 'comment' | 'project' | 'user';
    entityId: string;
    isPublic?: boolean;
    metadata?: Record<string, any>;
  }>): Promise<UploadResult[]> {
    const results: UploadResult[] = [];

    for (const fileData of data) {
      const result = await this.uploadFile(fileData);
      results.push(result);
    }

    return results;
  }

  /**
   * Get file by ID
   */
  async getFile(fileId: string): Promise<FileUpload | null> {
    const file = this.files.get(fileId);
    if (!file) {
      return null;
    }

    // Update last accessed and download count
    file.lastAccessed = new Date();
    file.downloadCount++;
    this.files.set(fileId, file);

    return file;
  }

  /**
   * Get files by entity
   */
  async getFilesByEntity(entityType: string, entityId: string): Promise<FileUpload[]> {
    return Array.from(this.files.values())
      .filter(file => file.entityType === entityType && file.entityId === entityId)
      .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
  }

  /**
   * Search files
   */
  async searchFiles(filter: FileFilter = {}): Promise<{
    files: FileUpload[];
    total: number;
    hasMore: boolean;
  }> {
    let files = Array.from(this.files.values());

    // Apply filters
    if (filter.entityType) {
      files = files.filter(file => file.entityType === filter.entityType);
    }

    if (filter.entityId) {
      files = files.filter(file => file.entityId === filter.entityId);
    }

    if (filter.uploadedBy) {
      files = files.filter(file => file.uploadedBy === filter.uploadedBy);
    }

    if (filter.mimeType && filter.mimeType.length > 0) {
      files = files.filter(file => filter.mimeType!.includes(file.mimeType));
    }

    if (filter.dateRange) {
      files = files.filter(file =>
        file.uploadedAt >= filter.dateRange!.start &&
        file.uploadedAt <= filter.dateRange!.end
      );
    }

    if (filter.search) {
      const searchTerms = filter.search.toLowerCase().split(' ');
      files = files.filter(file =>
        searchTerms.every(term =>
          file.originalName.toLowerCase().includes(term) ||
          file.filename.toLowerCase().includes(term) ||
          (file.metadata && JSON.stringify(file.metadata).toLowerCase().includes(term))
        )
      );
    }

    // Sort by upload date (newest first)
    files.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());

    // Apply pagination
    const total = files.length;
    const offset = filter.offset || 0;
    const limit = filter.limit || 50;
    const paginatedFiles = files.slice(offset, offset + limit);
    const hasMore = offset + limit < total;

    return {
      files: paginatedFiles,
      total,
      hasMore,
    };
  }

  /**
   * Delete file
   */
  async deleteFile(fileId: string, deletedBy: string): Promise<boolean> {
    const file = this.files.get(fileId);
    if (!file) {
      return false;
    }

    // Check permissions (in production would verify user can delete this file)
    if (file.uploadedBy !== deletedBy) {
      // Admin could delete any file, but for now, only uploader can delete
      return false;
    }

    // In production, this would delete from cloud storage
    this.files.delete(fileId);

    console.log(`File deleted: ${file.originalName} by ${deletedBy}`);
    return true;
  }

  /**
   * Update file metadata
   */
  async updateFileMetadata(fileId: string, metadata: Record<string, any>, updatedBy: string): Promise<FileUpload | null> {
    const file = this.files.get(fileId);
    if (!file) {
      return null;
    }

    // Check permissions
    if (file.uploadedBy !== updatedBy) {
      return null;
    }

    file.metadata = { ...file.metadata, ...metadata };
    this.files.set(fileId, file);

    return file;
  }

  /**
   * Get file statistics
   */
  async getFileStatistics(filters?: Partial<FileFilter>): Promise<{
    totalFiles: number;
    totalSize: number;
    byType: Record<string, number>;
    byEntityType: Record<string, number>;
    uploadTrend: Array<{
      date: string;
      count: number;
      size: number;
    }>;
    topUploaders: Array<{
      userId: string;
      count: number;
      size: number;
    }>;
  }> {
    let files = Array.from(this.files.values());

    // Apply filters
    if (filters?.entityType) {
      files = files.filter(file => file.entityType === filters.entityType);
    }

    if (filters?.uploadedBy) {
      files = files.filter(file => file.uploadedBy === filters.uploadedBy);
    }

    if (filters?.dateRange) {
      files = files.filter(file =>
        file.uploadedAt >= filters!.dateRange!.start &&
        file.uploadedAt <= filters!.dateRange!.end
      );
    }

    const byType: Record<string, number> = {};
    const byEntityType: Record<string, number> = {};
    const uploadTrend: Record<string, { count: number; size: number }> = {};
    const topUploaders: Record<string, { count: number; size: number }> = {};

    let totalSize = 0;

    for (const file of files) {
      // Count by type
      byType[file.mimeType] = (byType[file.mimeType] || 0) + 1;

      // Count by entity type
      byEntityType[file.entityType] = (byEntityType[file.entityType] || 0) + 1;

      // Upload trend by date
      const dateKey = file.uploadedAt.toISOString().split('T')[0];
      if (!uploadTrend[dateKey]) {
        uploadTrend[dateKey] = { count: 0, size: 0 };
      }
      uploadTrend[dateKey].count++;
      uploadTrend[dateKey].size += file.size;

      // Top uploaders
      if (!topUploaders[file.uploadedBy]) {
        topUploaders[file.uploadedBy] = { count: 0, size: 0 };
      }
      topUploaders[file.uploadedBy].count++;
      topUploaders[file.uploadedBy].size += file.size;

      totalSize += file.size;
    }

    // Convert upload trend to array and sort by date
    const uploadTrendArray = Object.entries(uploadTrend)
      .map(([date, data]) => ({ date, ...data }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // Convert top uploaders to array and sort by count
    const topUploadersArray = Object.entries(topUploaders)
      .map(([userId, data]) => ({ userId, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Top 10

    return {
      totalFiles: files.length,
      totalSize,
      byType,
      byEntityType,
      uploadTrend: uploadTrendArray,
      topUploaders: topUploadersArray,
    };
  }

  /**
   * Generate download URL for file
   */
  async generateDownloadUrl(fileId: string, expiresInSeconds?: number): Promise<string | null> {
    const file = this.files.get(fileId);
    if (!file) {
      return null;
    }

    // In production, this would generate a signed URL
    const expiry = expiresInSeconds || 3600; // Default 1 hour
    return `${file.url}?download=true&expires=${Date.now() + expiry * 1000}`;
  }

  /**
   * Validate file before upload
   */
  private validateFile(data: {
    originalName: string;
    mimeType: string;
    size: number;
  }): { valid: boolean; error?: string } {
    // Check file size
    if (data.size > this.maxFileSize) {
      return {
        valid: false,
        error: `File size exceeds maximum allowed size of ${this.formatFileSize(this.maxFileSize)}`,
      };
    }

    // Check MIME type
    if (!this.allowedMimeTypes.includes(data.mimeType)) {
      return {
        valid: false,
        error: `File type ${data.mimeType} is not allowed`,
      };
    }

    // Check filename
    if (!data.originalName || data.originalName.trim().length === 0) {
      return {
        valid: false,
        error: 'Filename is required',
      };
    }

    // Check for dangerous extensions
    const dangerousExtensions = ['.exe', '.bat', '.cmd', '.scr', '.pif', '.com'];
    const extension = data.originalName.toLowerCase().substring(data.originalName.lastIndexOf('.'));
    if (dangerousExtensions.includes(extension)) {
      return {
        valid: false,
        error: 'File type not allowed for security reasons',
      };
    }

    return { valid: true };
  }

  private isImage(mimeType: string): boolean {
    return mimeType.startsWith('image/');
  }

  private generateFilename(originalName: string, mimeType: string): string {
    const extension = originalName.substring(originalName.lastIndexOf('.'));
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9);
    return `${timestamp}_${random}${extension}`;
  }

  private generateFileUrl(filename: string): string {
    // In production, this would be the actual cloud storage URL
    return `https://cdn.example.com/files/${filename}`;
  }

  private generateThumbnailUrl(filename: string): string {
    // In production, this would be the actual thumbnail URL
    const nameWithoutExt = filename.substring(0, filename.lastIndexOf('.'));
    return `https://cdn.example.com/thumbnails/${nameWithoutExt}_thumb.jpg`;
  }

  private generateFileId(): string {
    return `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  private setupCleanupInterval(): void {
    // Clean up expired files every hour
    setInterval(() => {
      this.cleanupExpiredFiles();
    }, 60 * 60 * 1000);
  }

  private cleanupExpiredFiles(): void {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [fileId, file] of this.files.entries()) {
      if (file.expiresAt && file.expiresAt.getTime() < now) {
        this.files.delete(fileId);
        cleanedCount++;
        console.log(`Cleaned up expired file: ${file.originalName}`);
      }
    }

    if (cleanedCount > 0) {
      console.log(`Cleaned up ${cleanedCount} expired files`);
    }
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down File Service...');
    console.log(`Total files: ${this.files.size}`);
    console.log('File Service shutdown complete');
  }
}