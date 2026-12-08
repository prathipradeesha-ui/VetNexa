-- Video consultations: the meeting link the vet adds when confirming.
-- AlterTable
ALTER TABLE `Consultation` ADD COLUMN `meetingUrl` VARCHAR(300) NULL;
