-- Email notifications: a per-person setting, and a log so each care reminder is emailed once.
-- AlterTable
ALTER TABLE `User` ADD COLUMN `emailNotifications` BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE `ReminderEmail` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `recordId` VARCHAR(191) NOT NULL,
    `dueDate` DATE NOT NULL,
    `sentAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ReminderEmail_userId_idx`(`userId`),
    UNIQUE INDEX `ReminderEmail_recordId_dueDate_key`(`recordId`, `dueDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ReminderEmail` ADD CONSTRAINT `ReminderEmail_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReminderEmail` ADD CONSTRAINT `ReminderEmail_recordId_fkey` FOREIGN KEY (`recordId`) REFERENCES `HealthRecord`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

