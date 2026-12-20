-- WhatsApp consultation messages: a per-person opt-in (off by default) and a log of every
-- message with its delivery status. No existing data is changed.
-- AlterTable
ALTER TABLE `User` ADD COLUMN `whatsappNotifications` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `WhatsAppMessage` (
    `id` VARCHAR(191) NOT NULL,
    `consultationId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `kind` ENUM('CONFIRMED', 'RESCHEDULED', 'CANCELLED', 'REMINDER') NOT NULL,
    `scheduledFor` DATETIME(3) NOT NULL,
    `toPhone` VARCHAR(20) NOT NULL,
    `templateName` VARCHAR(100) NOT NULL,
    `params` JSON NOT NULL,
    `status` ENUM('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED') NOT NULL DEFAULT 'QUEUED',
    `providerMessageId` VARCHAR(191) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `nextAttemptAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `errorCode` VARCHAR(40) NULL,
    `errorMessage` VARCHAR(300) NULL,
    `sentAt` DATETIME(3) NULL,
    `deliveredAt` DATETIME(3) NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `WhatsAppMessage_providerMessageId_key`(`providerMessageId`),
    INDEX `WhatsAppMessage_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
    INDEX `WhatsAppMessage_userId_idx`(`userId`),
    UNIQUE INDEX `WhatsAppMessage_consultationId_kind_scheduledFor_key`(`consultationId`, `kind`, `scheduledFor`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WhatsAppMessage` ADD CONSTRAINT `WhatsAppMessage_consultationId_fkey` FOREIGN KEY (`consultationId`) REFERENCES `Consultation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WhatsAppMessage` ADD CONSTRAINT `WhatsAppMessage_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
