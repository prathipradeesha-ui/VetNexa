-- Rescue reports can carry the result of a wound check made with the report.
-- AlterTable
ALTER TABLE `RescueReport` ADD COLUMN `woundCheckTriage` ENUM('ROUTINE', 'CONSULT', 'URGENT', 'UNABLE') NULL,
    ADD COLUMN `woundCheckSummary` VARCHAR(300) NULL;
