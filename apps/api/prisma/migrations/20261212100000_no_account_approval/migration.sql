-- Rescuer and vet accounts no longer wait for an administrator: activate the ones waiting.
UPDATE `User` SET `rescuerVerifiedAt` = NOW(3)
WHERE `role` = 'RESCUER' AND `rescuerVerifiedAt` IS NULL;

UPDATE `VetProfile` SET `isVerified` = true, `verifiedAt` = NOW(3)
WHERE `isVerified` = false;
