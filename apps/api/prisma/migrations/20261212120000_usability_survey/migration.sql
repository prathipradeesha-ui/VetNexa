-- Usability survey answers (System Usability Scale).
-- CreateTable
CREATE TABLE `UsabilityResponse` (
    `id` VARCHAR(191) NOT NULL,
    `role` VARCHAR(20) NOT NULL,
    `device` VARCHAR(20) NOT NULL,
    `answers` JSON NOT NULL,
    `score` DOUBLE NOT NULL,
    `features` JSON NOT NULL,
    `comments` TEXT NULL,
    `userId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `UsabilityResponse_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

