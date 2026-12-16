-- Vaccination becomes three states. Existing listings keep their meaning: "vaccinated" becomes
-- COMPLETE and "not vaccinated" becomes NOT_STARTED. No listing is removed or changed otherwise.

-- AlterTable
ALTER TABLE `AdoptionListing` ADD COLUMN `vaccination` ENUM('NOT_STARTED', 'STARTED', 'COMPLETE') NOT NULL DEFAULT 'NOT_STARTED';

-- Carry over the existing answers before the old column is removed.
UPDATE `AdoptionListing` SET `vaccination` = 'COMPLETE' WHERE `isVaccinated` = true;

-- AlterTable
ALTER TABLE `AdoptionListing` DROP COLUMN `isVaccinated`;
