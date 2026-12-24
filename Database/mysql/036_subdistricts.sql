CREATE TABLE IF NOT EXISTS `SubDistricts`
(
    `Id` char(36) NOT NULL,
    `DistrictId` char(36) NOT NULL,
    `Name` varchar(100) NOT NULL,
    PRIMARY KEY (`Id`),
    UNIQUE KEY `UQ_SubDistricts_District_Name` (`DistrictId`, `Name`),
    KEY `IX_SubDistricts_DistrictId` (`DistrictId`),
    CONSTRAINT `FK_SubDistricts_District` FOREIGN KEY (`DistrictId`) REFERENCES `Districts` (`Id`)
);
