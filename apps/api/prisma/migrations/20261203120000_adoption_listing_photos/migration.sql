-- CreateTable
CREATE TABLE `AdoptionListingPhoto` (
    `id` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NOT NULL,
    `url` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AdoptionListingPhoto_listingId_createdAt_idx`(`listingId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AdoptionListingPhoto` ADD CONSTRAINT `AdoptionListingPhoto_listingId_fkey` FOREIGN KEY (`listingId`) REFERENCES `AdoptionListing`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

