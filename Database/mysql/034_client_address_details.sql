ALTER TABLE `Clients`
    ADD COLUMN `PresentAddress` varchar(500) NULL AFTER `CompanyAddress`,
    ADD COLUMN `CountryId` char(36) NULL AFTER `PresentAddress`,
    ADD COLUMN `StateId` char(36) NULL AFTER `CountryId`,
    ADD COLUMN `DistrictId` char(36) NULL AFTER `StateId`,
    ADD KEY `IX_Clients_CountryId` (`CountryId`),
    ADD KEY `IX_Clients_StateId` (`StateId`),
    ADD KEY `IX_Clients_DistrictId` (`DistrictId`),
    ADD CONSTRAINT `FK_Clients_Country` FOREIGN KEY (`CountryId`) REFERENCES `Countries` (`Id`),
    ADD CONSTRAINT `FK_Clients_State` FOREIGN KEY (`StateId`) REFERENCES `States` (`Id`),
    ADD CONSTRAINT `FK_Clients_District` FOREIGN KEY (`DistrictId`) REFERENCES `Districts` (`Id`);
