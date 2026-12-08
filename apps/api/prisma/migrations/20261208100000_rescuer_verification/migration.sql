-- Rescuer approval: new rescuer accounts wait for an administrator before they can see the
-- rescue board, reporters' details or publish adoption ads.
-- AlterTable
ALTER TABLE `User` ADD COLUMN `rescuerVerifiedAt` DATETIME(3) NULL;

-- Rescuers who already use the platform keep working: they are treated as approved today.
UPDATE `User` SET `rescuerVerifiedAt` = CURRENT_TIMESTAMP(3) WHERE `role` = 'RESCUER';
