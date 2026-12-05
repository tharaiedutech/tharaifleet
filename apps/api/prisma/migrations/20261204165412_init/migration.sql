-- CreateEnum
CREATE TYPE "FuelType" AS ENUM ('DIESEL', 'PETROL', 'CNG', 'ELECTRIC');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PAID', 'PARTIAL', 'UNPAID');

-- CreateEnum
CREATE TYPE "ApprovalState" AS ENUM ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- CreateEnum
CREATE TYPE "SalaryType" AS ENUM ('MONTHLY', 'DAILY', 'TRIP_BASED', 'KM_BASED');

-- CreateEnum
CREATE TYPE "PersonCategory" AS ENUM ('DRIVER', 'EMPLOYEE', 'SUPERVISOR');

-- CreateEnum
CREATE TYPE "AttendanceKind" AS ENUM ('VEHICLE', 'DRIVER', 'EMPLOYEE', 'SUPERVISOR');

-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('SCHEDULED', 'STARTED', 'ENDED', 'NOT_OPERATED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TripType" AS ENUM ('PICKUP', 'DROP');

-- CreateEnum
CREATE TYPE "FuelSource" AS ENUM ('STATION', 'BOWSER', 'FUEL_CARD');

-- CreateEnum
CREATE TYPE "EntryMode" AS ENUM ('MANUAL', 'AUTO');

-- CreateEnum
CREATE TYPE "LedgerType" AS ENUM ('CREDIT', 'DEBIT');

-- CreateEnum
CREATE TYPE "ComponentCategory" AS ENUM ('EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION');

-- CreateEnum
CREATE TYPE "ComponentMethod" AS ENUM ('FIXED', 'FORMULA', 'ATTENDANCE_BASED', 'TRIP_KM_BASED', 'SLAB');

-- CreateEnum
CREATE TYPE "DailyRateBasis" AS ENUM ('DAYS_22', 'DAYS_26', 'ACTUAL_WORKING_DAYS');

-- CreateEnum
CREATE TYPE "PayslipStatus" AS ENUM ('DRAFT', 'GENERATED', 'PAID');

-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('ACTIVE', 'CLOSED', 'FORECLOSED');

-- CreateEnum
CREATE TYPE "EmiStatus" AS ENUM ('DUE', 'PAID', 'OVERDUE');

-- CreateEnum
CREATE TYPE "TyreStatus" AS ENUM ('IN_STOCK', 'DISTRIBUTED', 'IN_USE', 'AT_RETREAD', 'RETREADED', 'SCRAPPED');

-- CreateEnum
CREATE TYPE "TyrePosition" AS ENUM ('FL', 'FR', 'RLO', 'RLI', 'RRI', 'RRO', 'STEPNEY');

-- CreateEnum
CREATE TYPE "TyreCondition" AS ENUM ('GOOD', 'FAIR', 'POOR', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ScopeLevel" AS ENUM ('BRANCH', 'ZONE', 'SITE', 'ROUTE');

-- CreateEnum
CREATE TYPE "MaintenanceKind" AS ENUM ('PREVENTIVE', 'CORRECTIVE', 'ACCIDENT');

-- CreateEnum
CREATE TYPE "IncidentNature" AS ENUM ('PREDICTIVE', 'BREAKDOWN', 'ACCIDENT');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "JobCardSource" AS ENUM ('PM', 'BREAKDOWN', 'MANUAL');

-- CreateEnum
CREATE TYPE "JobCardStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CLOSED');

-- CreateEnum
CREATE TYPE "BatteryStatus" AS ENUM ('IN_STOCK', 'INSTALLED', 'UNDER_SERVICE', 'REPLACED', 'SCRAPPED');

-- CreateEnum
CREATE TYPE "GpsPaymentType" AS ENUM ('MONTHLY', 'ONE_TIME');

-- CreateEnum
CREATE TYPE "RagStatus" AS ENUM ('GREEN', 'AMBER', 'RED');

-- CreateEnum
CREATE TYPE "TicketClass" AS ENUM ('FLEET_INCIDENT', 'SOFTWARE_ISSUE');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "FormEvent" AS ENUM ('TRIP_START', 'TRIP_LIVE', 'TRIP_END', 'TRIP_COMPLETION', 'EXPENSE', 'FUEL');

-- CreateEnum
CREATE TYPE "AlertGroup" AS ENUM ('DOCUMENT_EXPIRY', 'TYRE', 'LOAN_EMI', 'MAINTENANCE', 'BATTERY', 'VEHICLE_AGE', 'ATTENDANCE', 'BIRTHDAY', 'TASKS');

-- CreateEnum
CREATE TYPE "NotifyChannel" AS ENUM ('IN_APP', 'SMS', 'EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT,
    "gstin" TEXT,
    "pan" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "logoKey" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MasterValue" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MasterValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sequence" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Sequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "allSites" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "id" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "canView" BOOLEAN NOT NULL DEFAULT false,
    "canAdd" BOOLEAN NOT NULL DEFAULT false,
    "canEdit" BOOLEAN NOT NULL DEFAULT false,
    "canDelete" BOOLEAN NOT NULL DEFAULT false,
    "canExport" BOOLEAN NOT NULL DEFAULT false,
    "canApprove" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "dob" DATE,
    "passwordHash" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "lastLoginAt" TIMESTAMP(3),
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserScope" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "branchId" TEXT,
    "siteId" TEXT,

    CONSTRAINT "UserScope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserTableSetting" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tableKey" TEXT NOT NULL,
    "settings" JSONB NOT NULL,

    CONSTRAINT "UserTableSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" TEXT,
    "officeType" TEXT,
    "name" TEXT NOT NULL,
    "officeNo" TEXT,
    "floors" INTEGER,
    "rooms" INTEGER,
    "sqFt" INTEGER,
    "address" TEXT,
    "country" TEXT DEFAULT 'India',
    "state" TEXT,
    "city" TEXT,
    "pincode" TEXT,
    "ownerName" TEXT,
    "ownerMobile" TEXT,
    "ownerEmail" TEXT,
    "ownerAddress" TEXT,
    "ownerAadhaar" TEXT,
    "ownerPan" TEXT,
    "ownerGst" TEXT,
    "rentType" TEXT,
    "rentStart" DATE,
    "rentEnd" DATE,
    "monthlyRent" DECIMAL(14,2),
    "bankName" TEXT,
    "bankAccountNo" TEXT,
    "bankIfsc" TEXT,
    "bankHolder" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "inactiveReason" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Zone" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT,
    "radiusKm" DECIMAL(8,2),
    "branchId" TEXT,
    "clientId" TEXT,
    "targetMarginPct" DECIMAL(5,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Zone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Site" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "address" TEXT,
    "lat" DECIMAL(10,7),
    "lng" DECIMAL(10,7),
    "geofenceMeters" INTEGER DEFAULT 300,
    "zoneId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Site_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Route" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "effectiveDate" DATE,
    "dropPlace" TEXT,
    "shiftCode" TEXT,
    "rotation" TEXT,
    "freezeKm" DECIMAL(10,2),
    "defaultVehicleId" TEXT,
    "defaultDriverId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Route_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoutePickupPoint" (
    "id" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "lat" DECIMAL(10,7),
    "lng" DECIMAL(10,7),
    "pickupTime" TEXT,

    CONSTRAINT "RoutePickupPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gstin" TEXT,
    "contactName" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "contractNo" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "siteId" TEXT,
    "fuelModel" TEXT NOT NULL,
    "baseFuelRate" DECIMAL(8,2),
    "baseMonthlyRent" DECIMAL(14,2) NOT NULL,
    "kmLimit" DECIMAL(10,2),
    "extraKmRate" DECIMAL(8,2),
    "hourLimit" DECIMAL(8,2),
    "extraHourRate" DECIMAL(8,2),
    "validFrom" DATE NOT NULL,
    "validTo" DATE,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "remarks" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractVehicle" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "monthlyRent" DECIMAL(14,2),

    CONSTRAINT "ContractVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractRoute" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,

    CONSTRAINT "ContractRoute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankAccount" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountName" TEXT,
    "accountNo" TEXT NOT NULL,
    "ifsc" TEXT,
    "branchName" TEXT,
    "isCash" BOOLEAN NOT NULL DEFAULT false,
    "openingBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "openingDate" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "regNo" TEXT NOT NULL,
    "enrolledDate" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "siteId" TEXT,
    "routeId" TEXT,
    "registrationDate" DATE,
    "vehicleType" TEXT NOT NULL,
    "fuelType" "FuelType" NOT NULL,
    "ownershipType" TEXT,
    "operationType" TEXT,
    "brand" TEXT,
    "model" TEXT,
    "engineNo" TEXT,
    "isAc" BOOLEAN NOT NULL DEFAULT false,
    "chassisNo" TEXT,
    "emissionNorms" TEXT,
    "manufacturedYear" INTEGER,
    "bodyType" TEXT,
    "rtoName" TEXT,
    "cylinders" INTEGER,
    "colour" TEXT,
    "noc" TEXT,
    "seatCapacity" INTEGER,
    "totalSeater" INTEGER,
    "totalSleeper" INTEGER,
    "ownerCount" INTEGER,
    "tankCapacity" DECIMAL(8,2),
    "noOfWheels" INTEGER,
    "noOfStepney" INTEGER,
    "targetMileage" DECIMAL(6,2),
    "mileageFactor" DECIMAL(6,3),
    "vehicleLengthFt" DECIMAL(6,2),
    "ownerName" TEXT,
    "ownerFatherName" TEXT,
    "ownerPresentAddress" TEXT,
    "ownerPermanentAddress" TEXT,
    "insuranceCompany" TEXT,
    "insurancePolicyNo" TEXT,
    "insuranceIssued" DATE,
    "insuranceExpiry" DATE,
    "isFinanced" BOOLEAN NOT NULL DEFAULT false,
    "financierName" TEXT,
    "roadTaxPaid" DATE,
    "roadTaxExpiry" DATE,
    "fitnessIssued" DATE,
    "fitnessExpiry" DATE,
    "permitNo" TEXT,
    "permitExpiry" DATE,
    "pollutionCertNo" TEXT,
    "pollutionIssued" DATE,
    "pollutionExpiry" DATE,
    "nationalPermitNo" TEXT,
    "nationalPermitExpiry" DATE,
    "permitIssuedBy" TEXT,
    "aitpDate" DATE,
    "authorizationExpiry" DATE,
    "greenTaxExpiry" DATE,
    "tempPermitExpiry" DATE,
    "borderTaxExpiry" DATE,
    "lastParivahanSync" TIMESTAMP(3),
    "currentOdometer" DECIMAL(12,1),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "inactiveReason" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehiclePermit" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "number" TEXT,
    "issuedDate" DATE,
    "expiryDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehiclePermit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrafficChallan" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "challanNo" TEXT NOT NULL,
    "vehicleId" TEXT,
    "vehicleRegNo" TEXT NOT NULL,
    "challanDate" TIMESTAMP(3) NOT NULL,
    "violator" TEXT,
    "dlOrRc" TEXT,
    "status" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paymentSource" TEXT,
    "offence" TEXT,
    "location" TEXT,
    "source" "EntryMode" NOT NULL DEFAULT 'MANUAL',
    "rawPayload" JSONB,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TrafficChallan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Driver" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "uniqueId" TEXT NOT NULL,
    "driverCode" TEXT NOT NULL,
    "profilePhotoKey" TEXT,
    "fullName" TEXT NOT NULL,
    "fatherOrMotherName" TEXT,
    "gender" "Gender" NOT NULL,
    "mobile" TEXT NOT NULL,
    "altMobile" TEXT,
    "dateOfJoining" DATE,
    "dob" DATE,
    "email" TEXT,
    "bloodGroup" TEXT,
    "permanentAddress" TEXT,
    "permanentPin" TEXT,
    "temporaryAddress" TEXT,
    "temporaryPin" TEXT,
    "location" TEXT,
    "siteId" TEXT,
    "licenseNo" TEXT,
    "licenseRtoCode" TEXT,
    "licenseRtoName" TEXT,
    "licenseState" TEXT,
    "licenseTrIssue" DATE,
    "licenseTrExpiry" DATE,
    "licenseNtIssue" DATE,
    "licenseNtExpiry" DATE,
    "badgeNo" TEXT,
    "badgeIssued" DATE,
    "badgeExpiry" DATE,
    "pvcExpiry" DATE,
    "bgvExpiry" DATE,
    "medicalExpiry" DATE,
    "aadhaarNo" TEXT,
    "salaryType" "SalaryType",
    "salary" DECIMAL(12,2),
    "esiNo" TEXT,
    "epfUan" TEXT,
    "bankName" TEXT,
    "bankAccountNo" TEXT,
    "bankIfsc" TEXT,
    "bankHolder" TEXT,
    "autoRenew" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "lastVerifiedAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "inactiveReason" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverReference" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relation" TEXT,
    "mobile" TEXT,
    "address" TEXT,

    CONSTRAINT "DriverReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportStaff" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "jobRole" TEXT NOT NULL,
    "address" TEXT,
    "contact" TEXT,
    "siteId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "SupportStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "uniqueId" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dob" DATE NOT NULL,
    "phone" TEXT NOT NULL,
    "secondaryMobile" TEXT,
    "email" TEXT,
    "gender" "Gender" NOT NULL,
    "qualification" TEXT,
    "degree" TEXT,
    "emergencyContact" TEXT,
    "spouseName" TEXT,
    "fatherName" TEXT,
    "motherName" TEXT,
    "bloodGroup" TEXT,
    "address" TEXT,
    "country" TEXT DEFAULT 'India',
    "state" TEXT,
    "city" TEXT,
    "aadhaarNo" TEXT,
    "dateOfJoining" DATE,
    "branchId" TEXT,
    "department" TEXT,
    "designation" TEXT,
    "category" TEXT,
    "salaryType" "SalaryType",
    "salary" DECIMAL(12,2),
    "bankName" TEXT,
    "bankAccountNo" TEXT,
    "bankIfsc" TEXT,
    "pfNo" TEXT,
    "esiNo" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "relievedDate" DATE,
    "inactiveReason" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supervisor" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "dob" DATE,
    "rangeMeters" INTEGER NOT NULL DEFAULT 200,
    "address" TEXT,
    "bloodGroup" TEXT,
    "emergencyContacts" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Supervisor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupervisorSite" (
    "supervisorId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,

    CONSTRAINT "SupervisorSite_pkey" PRIMARY KEY ("supervisorId","siteId")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "AttendanceKind" NOT NULL,
    "date" DATE NOT NULL,
    "code" TEXT NOT NULL,
    "remarks" TEXT,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "employeeId" TEXT,
    "supervisorId" TEXT,
    "siteId" TEXT,
    "checkInAt" TIMESTAMP(3),
    "checkInLat" DECIMAL(10,7),
    "checkInLng" DECIMAL(10,7),
    "checkInAddress" TEXT,
    "checkOutAt" TIMESTAMP(3),
    "checkOutLat" DECIMAL(10,7),
    "checkOutLng" DECIMAL(10,7),
    "checkOutAddress" TEXT,
    "source" "EntryMode" NOT NULL DEFAULT 'MANUAL',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "tripType" "TripType" NOT NULL,
    "shiftCode" TEXT,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "freezeKm" DECIMAL(10,2),
    "startingPoint" TEXT,
    "endingPoint" TEXT,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "recurrence" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "RouteTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trip" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tripNo" TEXT NOT NULL,
    "tripDate" DATE NOT NULL,
    "siteId" TEXT NOT NULL,
    "routeId" TEXT,
    "routeName" TEXT,
    "routeCode" TEXT,
    "templateId" TEXT,
    "assignedVehicleId" TEXT,
    "operatedVehicleId" TEXT,
    "assignedDriverId" TEXT,
    "operatedDriverId" TEXT,
    "scheduledStart" TIMESTAMP(3) NOT NULL,
    "scheduledEnd" TIMESTAMP(3),
    "actualStart" TIMESTAMP(3),
    "actualEnd" TIMESTAMP(3),
    "status" "TripStatus" NOT NULL DEFAULT 'SCHEDULED',
    "shiftCode" TEXT,
    "department" TEXT,
    "tripType" "TripType" NOT NULL,
    "freezeKm" DECIMAL(10,2),
    "billingKm" DECIMAL(10,2),
    "startOdometer" DECIMAL(12,1),
    "endOdometer" DECIMAL(12,1),
    "odometerKm" DECIMAL(10,2),
    "gpsKm" DECIMAL(10,2),
    "startingPoint" TEXT,
    "endingPoint" TEXT,
    "tollsCrossed" INTEGER NOT NULL DEFAULT 0,
    "tollAmount" DECIMAL(10,2),
    "isEscortTrip" BOOLEAN NOT NULL DEFAULT false,
    "approvalState" "ApprovalState" NOT NULL DEFAULT 'NOT_REQUIRED',
    "remarks" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelStation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "supplierName" TEXT,
    "address" TEXT,
    "contact" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FuelStation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelStationSite" (
    "stationId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,

    CONSTRAINT "FuelStationSite_pkey" PRIMARY KEY ("stationId","siteId")
);

-- CreateTable
CREATE TABLE "Bowser" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "capacityL" DECIMAL(10,2) NOT NULL,
    "fuelType" "FuelType" NOT NULL DEFAULT 'DIESEL',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Bowser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BowserEntry" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL,
    "bowserId" TEXT NOT NULL,
    "stationId" TEXT,
    "fuelType" "FuelType" NOT NULL,
    "qty" DECIMAL(10,2) NOT NULL,
    "rate" DECIMAL(8,2) NOT NULL,
    "cost" DECIMAL(14,2) NOT NULL,
    "paidAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "invoiceNo" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BowserEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelEntry" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL,
    "source" "FuelSource" NOT NULL,
    "entryMode" "EntryMode" NOT NULL DEFAULT 'MANUAL',
    "stationId" TEXT,
    "bowserId" TEXT,
    "fuelCardTxnId" TEXT,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT,
    "siteId" TEXT,
    "fuelType" "FuelType" NOT NULL,
    "odometer" DECIMAL(12,1),
    "prevOdometer" DECIMAL(12,1),
    "kmSinceLast" DECIMAL(10,2),
    "qty" DECIMAL(10,2) NOT NULL,
    "rate" DECIMAL(8,2) NOT NULL,
    "cost" DECIMAL(14,2) NOT NULL,
    "mileage" DECIMAL(6,2),
    "isFullTank" BOOLEAN NOT NULL DEFAULT true,
    "paidAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "billNo" TEXT,
    "approvalState" "ApprovalState" NOT NULL DEFAULT 'NOT_REQUIRED',
    "remarks" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FuelEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelCardTxn" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'BPCL',
    "txnId" TEXT NOT NULL,
    "txnDate" TIMESTAMP(3) NOT NULL,
    "product" TEXT NOT NULL,
    "qty" DECIMAL(10,2) NOT NULL,
    "rate" DECIMAL(8,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "vehicleId" TEXT,
    "vehicleRegNo" TEXT,
    "stationName" TEXT,
    "location" TEXT,
    "wallet" TEXT,
    "walletBalance" DECIMAL(14,2),
    "rawPayload" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FuelCardTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBluePurchase" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "purchaseFrom" TEXT NOT NULL,
    "maker" TEXT NOT NULL,
    "invoiceNo" TEXT,
    "litres" DECIMAL(10,2) NOT NULL,
    "containers" INTEGER,
    "amount" DECIMAL(14,2),
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AdBluePurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBlueDistribution" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "distDate" DATE NOT NULL,
    "maker" TEXT NOT NULL,
    "containers" INTEGER NOT NULL,
    "litres" DECIMAL(10,2) NOT NULL,
    "handoverBy" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AdBlueDistribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBlueEntry" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entryDate" DATE NOT NULL,
    "siteId" TEXT,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT,
    "odometer" DECIMAL(12,1),
    "litres" DECIMAL(10,2) NOT NULL,
    "refillDate" DATE,
    "kmSinceLast" DECIMAL(10,2),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AdBlueEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBlueReturn" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "returnDate" DATE NOT NULL,
    "maker" TEXT NOT NULL,
    "containers" INTEGER NOT NULL,
    "litres" DECIMAL(10,2) NOT NULL,
    "returnBy" TEXT,
    "returnTo" TEXT,
    "amount" DECIMAL(14,2),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AdBlueReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollComponent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "category" "ComponentCategory" NOT NULL,
    "method" "ComponentMethod" NOT NULL,
    "amount" DECIMAL(12,2),
    "formula" TEXT,
    "slabs" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PayrollComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "forCategory" "PersonCategory" NOT NULL,
    "dailyRateBasis" "DailyRateBasis" NOT NULL DEFAULT 'DAYS_26',
    "cycleStartDay" INTEGER NOT NULL DEFAULT 1,
    "holidayPaid" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PayrollTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollTemplateComponent" (
    "templateId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "amountOverride" DECIMAL(12,2),
    "formulaOverride" TEXT,

    CONSTRAINT "PayrollTemplateComponent_pkey" PRIMARY KEY ("templateId","componentId")
);

-- CreateTable
CREATE TABLE "SalaryAssignment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "category" "PersonCategory" NOT NULL,
    "driverId" TEXT,
    "employeeId" TEXT,
    "supervisorId" TEXT,
    "templateId" TEXT NOT NULL,
    "basicMonthly" DECIMAL(12,2) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "overrides" JSONB,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "SalaryAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payslip" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "payslipNo" TEXT NOT NULL,
    "category" "PersonCategory" NOT NULL,
    "driverId" TEXT,
    "employeeId" TEXT,
    "supervisorId" TEXT,
    "templateId" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "workingDays" DECIMAL(5,2) NOT NULL,
    "presentDays" DECIMAL(5,2) NOT NULL,
    "paidLeaveDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "halfDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "holidayDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "tripCount" INTEGER NOT NULL DEFAULT 0,
    "totalKm" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "grossEarnings" DECIMAL(14,2) NOT NULL,
    "totalDeductions" DECIMAL(14,2) NOT NULL,
    "employerContrib" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "netPay" DECIMAL(14,2) NOT NULL,
    "status" "PayslipStatus" NOT NULL DEFAULT 'GENERATED',
    "inputs" JSONB,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Payslip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayslipLine" (
    "id" TEXT NOT NULL,
    "payslipId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "ComponentCategory" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "basis" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PayslipLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DayBookEntry" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entryDate" DATE NOT NULL,
    "type" "LedgerType" NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "paymentMode" TEXT,
    "reference" TEXT,
    "bankAccountId" TEXT,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "DayBookEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "reportGroup" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "expenseDate" DATE NOT NULL,
    "vehicleId" TEXT,
    "expenseType" TEXT,
    "driverId" TEXT,
    "siteId" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "paidAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "remarks" TEXT,
    "approvedBy" TEXT,
    "hasBill" BOOLEAN NOT NULL DEFAULT false,
    "approvalState" "ApprovalState" NOT NULL DEFAULT 'NOT_REQUIRED',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "loanUid" TEXT NOT NULL,
    "loanType" TEXT NOT NULL,
    "referenceId" TEXT,
    "loanFor" TEXT NOT NULL,
    "vehicleId" TEXT,
    "siteId" TEXT,
    "principal" DECIMAL(14,2) NOT NULL,
    "interestPct" DECIMAL(6,3) NOT NULL,
    "tenureMonths" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "emiAmount" DECIMAL(14,2) NOT NULL,
    "emiDueDay" INTEGER NOT NULL,
    "banker" TEXT NOT NULL,
    "accountNo" TEXT,
    "remarks" TEXT,
    "status" "LoanStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmiSchedule" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "installmentNo" INTEGER NOT NULL,
    "dueDate" DATE NOT NULL,
    "openingBal" DECIMAL(14,2) NOT NULL,
    "principal" DECIMAL(14,2) NOT NULL,
    "interest" DECIMAL(14,2) NOT NULL,
    "emiAmount" DECIMAL(14,2) NOT NULL,
    "closingBal" DECIMAL(14,2) NOT NULL,
    "status" "EmiStatus" NOT NULL DEFAULT 'DUE',
    "paidDate" DATE,
    "paidAmount" DECIMAL(14,2),
    "paymentRef" TEXT,

    CONSTRAINT "EmiSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeAdvance" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "advanceRef" TEXT NOT NULL,
    "personCategory" "PersonCategory" NOT NULL,
    "driverId" TEXT,
    "employeeId" TEXT,
    "advanceType" TEXT NOT NULL,
    "requestDate" DATE NOT NULL,
    "approvalDate" DATE,
    "approvedBy" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "recoveryStart" DATE NOT NULL,
    "monthlyDeduction" DECIMAL(12,2) NOT NULL,
    "installments" INTEGER NOT NULL,
    "paymentMode" TEXT,
    "approvalState" "ApprovalState" NOT NULL DEFAULT 'NOT_REQUIRED',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "EmployeeAdvance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvanceDeduction" (
    "id" TEXT NOT NULL,
    "advanceId" TEXT NOT NULL,
    "payslipId" TEXT,
    "deductDate" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "AdvanceDeduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vendor" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "vendorType" TEXT NOT NULL,
    "gstin" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TyreItem" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "model" TEXT,
    "pattern" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TyreItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tyre" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tyreUid" TEXT NOT NULL,
    "tyreNumber" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "vendorId" TEXT,
    "invoiceNo" TEXT,
    "price" DECIMAL(12,2) NOT NULL,
    "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "targetKm" INTEGER,
    "treadMm" DECIMAL(5,2),
    "status" "TyreStatus" NOT NULL DEFAULT 'IN_STOCK',
    "locationLevel" "ScopeLevel",
    "locationId" TEXT,
    "currentVehicleId" TEXT,
    "currentPosition" "TyrePosition",
    "runningKm" DECIMAL(12,1) NOT NULL DEFAULT 0,
    "retreadCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Tyre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TyreDistribution" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tyreId" TEXT NOT NULL,
    "batchRef" TEXT,
    "level" "ScopeLevel" NOT NULL,
    "targetId" TEXT NOT NULL,
    "handoverDate" DATE NOT NULL,
    "handoverBy" TEXT,
    "handoverTo" TEXT,
    "reason" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TyreDistribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TyreAllocation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tyreId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "position" "TyrePosition" NOT NULL,
    "allotDate" DATE NOT NULL,
    "fitmentKm" DECIMAL(12,1) NOT NULL,
    "removedAt" DATE,
    "removalKm" DECIMAL(12,1),
    "removalReason" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TyreAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TyreInspection" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tyreId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "inspectDate" DATE NOT NULL,
    "odometer" DECIMAL(12,1),
    "treadMm" DECIMAL(5,2),
    "pressurePsi" DECIMAL(5,1),
    "condition" "TyreCondition" NOT NULL,
    "cost" DECIMAL(10,2),
    "remarks" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TyreInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TyreRetread" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tyreId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "sentDate" DATE NOT NULL,
    "vendorId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "receivedDate" DATE,
    "cost" DECIMAL(10,2),
    "newTreadMm" DECIMAL(5,2),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TyreRetread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TyreScrap" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tyreId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "scrapDate" DATE NOT NULL,
    "runKm" DECIMAL(12,1),
    "scrapKm" DECIMAL(12,1),
    "scrapValue" DECIMAL(10,2),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TyreScrap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceBill" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entryDate" DATE NOT NULL,
    "billNo" TEXT,
    "billDate" DATE,
    "vendorId" TEXT NOT NULL,
    "workshop" TEXT,
    "vehicleId" TEXT NOT NULL,
    "odometer" DECIMAL(12,1),
    "kind" "MaintenanceKind" NOT NULL DEFAULT 'CORRECTIVE',
    "jobCardId" TEXT,
    "paymentType" TEXT NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "paidAmount" DECIMAL(14,2) NOT NULL,
    "balanceDue" DECIMAL(14,2) NOT NULL,
    "txnDate" DATE,
    "txnRef" TEXT,
    "remarks" TEXT,
    "approvalState" "ApprovalState" NOT NULL DEFAULT 'NOT_REQUIRED',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MaintenanceBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceBillItem" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(10,2) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "MaintenanceBillItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PmRule" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "intervalKm" INTEGER,
    "intervalDays" INTEGER,
    "lastServiceKm" DECIMAL(12,1),
    "lastServiceDate" DATE,
    "nextDueKm" DECIMAL(12,1),
    "nextDueDate" DATE,
    "status" TEXT NOT NULL DEFAULT 'OK',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PmRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "nature" "IncidentNature" NOT NULL,
    "severity" "Severity" NOT NULL,
    "machineState" TEXT,
    "issue" TEXT NOT NULL,
    "reportedOn" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "lat" DECIMAL(10,7),
    "lng" DECIMAL(10,7),
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMP(3),
    "downtimeHrs" DECIMAL(8,2),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobCard" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "jobCardNo" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "source" "JobCardSource" NOT NULL,
    "pmRuleId" TEXT,
    "incidentId" TEXT,
    "description" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "odometer" DECIMAL(12,1),
    "vendorId" TEXT,
    "workshop" TEXT,
    "status" "JobCardStatus" NOT NULL DEFAULT 'OPEN',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "JobCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobCardItem" (
    "id" TEXT NOT NULL,
    "jobCardId" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(10,2) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "JobCardItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warranty" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "warrantyNo" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "coverageKm" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Warranty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarrantyClaim" (
    "id" TEXT NOT NULL,
    "warrantyId" TEXT NOT NULL,
    "claimNo" TEXT NOT NULL,
    "claimDate" DATE NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "approvedAmount" DECIMAL(12,2),
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WarrantyClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Battery" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "serialNo" TEXT NOT NULL,
    "batteryType" TEXT,
    "capacityAh" INTEGER,
    "voltage" INTEGER,
    "colour" TEXT,
    "purchaseDate" DATE NOT NULL,
    "vendorId" TEXT NOT NULL,
    "invoiceNo" TEXT NOT NULL,
    "cost" DECIMAL(12,2) NOT NULL,
    "gstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "warrantyMonths" INTEGER NOT NULL,
    "warrantyStart" DATE NOT NULL,
    "warrantyEnd" DATE NOT NULL,
    "installationDate" DATE,
    "vehicleId" TEXT,
    "odometer" DECIMAL(12,1),
    "driverId" TEXT,
    "siteId" TEXT,
    "approvedBy" TEXT,
    "lastServiceDate" DATE,
    "nextServiceDue" DATE,
    "status" "BatteryStatus" NOT NULL DEFAULT 'IN_STOCK',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "inactiveDate" DATE,
    "notes" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Battery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BatteryService" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "batteryId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "serviceDate" DATE NOT NULL,
    "type" TEXT NOT NULL,
    "details" TEXT,
    "cost" DECIMAL(10,2),
    "doneBy" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BatteryService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GpsVendor" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gstin" TEXT,
    "sellerName" TEXT,
    "sellerPhone" TEXT,
    "sellerEmail" TEXT,
    "sellerAddress" TEXT,
    "startDate" DATE,
    "adapterKey" TEXT,
    "adapterConfig" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "GpsVendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GpsDevice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "vendorId" TEXT NOT NULL,
    "model" TEXT,
    "simNo" TEXT,
    "imei" TEXT NOT NULL,
    "paymentType" "GpsPaymentType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "planStart" DATE,
    "planEnd" DATE,
    "installDate" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "lastLat" DECIMAL(10,7),
    "lastLng" DECIMAL(10,7),
    "lastSpeed" DECIMAL(6,2),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "GpsDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GpsPosition" (
    "id" BIGSERIAL NOT NULL,
    "companyId" TEXT NOT NULL,
    "deviceId" TEXT,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "source" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lat" DECIMAL(10,7) NOT NULL,
    "lng" DECIMAL(10,7) NOT NULL,
    "speedKmph" DECIMAL(6,2),
    "heading" DECIMAL(5,1),
    "ignition" BOOLEAN,
    "odometer" DECIMAL(12,1),

    CONSTRAINT "GpsPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetPlan" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BudgetPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetRow" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "siteId" TEXT,
    "routeId" TEXT,
    "vehicleId" TEXT,
    "freezeKm" DECIMAL(10,2),
    "operatingDays" INTEGER,
    "billingKm" DECIMAL(10,2),
    "limitKm" DECIMAL(10,2),
    "extraKm" DECIMAL(10,2),
    "rent" DECIMAL(14,2),
    "extraKmAmount" DECIMAL(14,2),
    "extraHrsAmount" DECIMAL(14,2),
    "fuelRevision" DECIMAL(14,2),
    "tollAmount" DECIMAL(14,2),
    "totalRevenue" DECIMAL(14,2),
    "targetMarginPct" DECIMAL(5,2),
    "mileageKmpl" DECIMAL(6,2),
    "fuelRate" DECIMAL(8,2),
    "fuelCost" DECIMAL(14,2),
    "maintenanceCost" DECIMAL(14,2),
    "tyreCost" DECIMAL(14,2),
    "driverSalary" DECIMAL(14,2),
    "helperSalary" DECIMAL(14,2),
    "emiAmount" DECIMAL(14,2),
    "insuranceMonthly" DECIMAL(14,2),
    "taxPermitMonthly" DECIMAL(14,2),
    "overheads" DECIMAL(14,2),
    "totalCost" DECIMAL(14,2),
    "budgetProfit" DECIMAL(14,2),
    "budgetMarginPct" DECIMAL(6,2),
    "actualKm" DECIMAL(10,2),
    "actualRevenue" DECIMAL(14,2),
    "actualCost" DECIMAL(14,2),
    "actualProfit" DECIMAL(14,2),
    "rag" "RagStatus",
    "extra" JSONB,
    "syncedAt" TIMESTAMP(3),

    CONSTRAINT "BudgetRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalWorkflow" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "siteId" TEXT,
    "minAmount" DECIMAL(14,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "ApprovalWorkflow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalStep" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "stepNo" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "approverRoleId" TEXT,
    "approverUserId" TEXT,
    "thresholdAmount" DECIMAL(14,2),

    CONSTRAINT "ApprovalStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalRequest" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "summary" TEXT,
    "amount" DECIMAL(14,2),
    "currentStepNo" INTEGER NOT NULL,
    "totalSteps" INTEGER NOT NULL,
    "status" "ApprovalState" NOT NULL DEFAULT 'PENDING',
    "submittedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "ApprovalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalAction" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "stepNo" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "decision" "ApprovalState" NOT NULL,
    "comment" TEXT,
    "actedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovalAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticketNo" TEXT NOT NULL,
    "classification" "TicketClass" NOT NULL,
    "incidentType" TEXT,
    "category" TEXT,
    "reportFor" TEXT,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "routeId" TEXT,
    "shiftCode" TEXT,
    "location" TEXT,
    "subject" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3),
    "description" TEXT,
    "cause" TEXT,
    "responsiblePerson" TEXT,
    "priority" "Severity" NOT NULL DEFAULT 'MEDIUM',
    "workflowStage" TEXT NOT NULL DEFAULT 'REPORTED',
    "status" "TicketStatus" NOT NULL DEFAULT 'OPEN',
    "assignedToId" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketComment" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "event" "FormEvent" NOT NULL,
    "fields" JSONB NOT NULL,
    "siteIds" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FormTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormSubmission" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "templateVersion" INTEGER NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "values" JSONB NOT NULL,
    "lat" DECIMAL(10,7),
    "lng" DECIMAL(10,7),
    "submittedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertRule" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "group" "AlertGroup" NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "daysBefore" INTEGER NOT NULL DEFAULT 15,
    "repeatEveryDays" INTEGER,
    "ageThresholdYears" INTEGER,
    "sendSms" BOOLEAN NOT NULL DEFAULT false,
    "sendEmail" BOOLEAN NOT NULL DEFAULT false,
    "sendWhatsapp" BOOLEAN NOT NULL DEFAULT false,
    "phones" TEXT,
    "emails" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT,
    "ruleKey" TEXT,
    "group" "AlertGroup",
    "severity" "Severity" NOT NULL DEFAULT 'MEDIUM',
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "dedupeKey" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "channel" "NotifyChannel" NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "provider" TEXT,
    "providerRef" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomReport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "isShared" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "CustomReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "docType" TEXT,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MasterValue_companyId_group_value_key" ON "MasterValue"("companyId", "group", "value");

-- CreateIndex
CREATE UNIQUE INDEX "Sequence_companyId_key_key" ON "Sequence"("companyId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Role_companyId_name_key" ON "Role"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "RolePermission_roleId_module_key" ON "RolePermission"("roleId", "module");

-- CreateIndex
CREATE UNIQUE INDEX "User_companyId_email_key" ON "User"("companyId", "email");

-- CreateIndex
CREATE INDEX "UserScope_userId_idx" ON "UserScope"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserTableSetting_userId_tableKey_key" ON "UserTableSetting"("userId", "tableKey");

-- CreateIndex
CREATE INDEX "Branch_companyId_idx" ON "Branch"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Zone_companyId_code_key" ON "Zone"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Site_companyId_code_key" ON "Site"("companyId", "code");

-- CreateIndex
CREATE INDEX "Route_siteId_idx" ON "Route"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Route_companyId_code_key" ON "Route"("companyId", "code");

-- CreateIndex
CREATE INDEX "RoutePickupPoint_routeId_seq_idx" ON "RoutePickupPoint"("routeId", "seq");

-- CreateIndex
CREATE INDEX "Client_companyId_idx" ON "Client"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_companyId_contractNo_key" ON "Contract"("companyId", "contractNo");

-- CreateIndex
CREATE UNIQUE INDEX "ContractVehicle_contractId_vehicleId_key" ON "ContractVehicle"("contractId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractRoute_contractId_routeId_key" ON "ContractRoute"("contractId", "routeId");

-- CreateIndex
CREATE INDEX "BankAccount_companyId_idx" ON "BankAccount"("companyId");

-- CreateIndex
CREATE INDEX "Vehicle_companyId_isActive_idx" ON "Vehicle"("companyId", "isActive");

-- CreateIndex
CREATE INDEX "Vehicle_siteId_idx" ON "Vehicle"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_companyId_regNo_key" ON "Vehicle"("companyId", "regNo");

-- CreateIndex
CREATE UNIQUE INDEX "TrafficChallan_companyId_challanNo_key" ON "TrafficChallan"("companyId", "challanNo");

-- CreateIndex
CREATE INDEX "Driver_companyId_isActive_idx" ON "Driver"("companyId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Driver_companyId_uniqueId_key" ON "Driver"("companyId", "uniqueId");

-- CreateIndex
CREATE UNIQUE INDEX "Driver_companyId_driverCode_key" ON "Driver"("companyId", "driverCode");

-- CreateIndex
CREATE INDEX "SupportStaff_companyId_idx" ON "SupportStaff"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_companyId_uniqueId_key" ON "Employee"("companyId", "uniqueId");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_companyId_employeeCode_key" ON "Employee"("companyId", "employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "Supervisor_userId_key" ON "Supervisor"("userId");

-- CreateIndex
CREATE INDEX "Supervisor_companyId_idx" ON "Supervisor"("companyId");

-- CreateIndex
CREATE INDEX "Attendance_companyId_kind_date_idx" ON "Attendance"("companyId", "kind", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_vehicleId_date_key" ON "Attendance"("vehicleId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_driverId_date_key" ON "Attendance"("driverId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_employeeId_date_key" ON "Attendance"("employeeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_supervisorId_date_key" ON "Attendance"("supervisorId", "date");

-- CreateIndex
CREATE INDEX "RouteTemplate_companyId_siteId_idx" ON "RouteTemplate"("companyId", "siteId");

-- CreateIndex
CREATE INDEX "Trip_companyId_tripDate_idx" ON "Trip"("companyId", "tripDate");

-- CreateIndex
CREATE INDEX "Trip_siteId_tripDate_idx" ON "Trip"("siteId", "tripDate");

-- CreateIndex
CREATE INDEX "Trip_operatedVehicleId_tripDate_idx" ON "Trip"("operatedVehicleId", "tripDate");

-- CreateIndex
CREATE INDEX "Trip_operatedDriverId_tripDate_idx" ON "Trip"("operatedDriverId", "tripDate");

-- CreateIndex
CREATE UNIQUE INDEX "Trip_companyId_tripNo_key" ON "Trip"("companyId", "tripNo");

-- CreateIndex
CREATE INDEX "FuelStation_companyId_idx" ON "FuelStation"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Bowser_vehicleId_key" ON "Bowser"("vehicleId");

-- CreateIndex
CREATE INDEX "BowserEntry_companyId_entryDate_idx" ON "BowserEntry"("companyId", "entryDate");

-- CreateIndex
CREATE UNIQUE INDEX "FuelEntry_fuelCardTxnId_key" ON "FuelEntry"("fuelCardTxnId");

-- CreateIndex
CREATE INDEX "FuelEntry_companyId_entryDate_idx" ON "FuelEntry"("companyId", "entryDate");

-- CreateIndex
CREATE INDEX "FuelEntry_vehicleId_entryDate_idx" ON "FuelEntry"("vehicleId", "entryDate");

-- CreateIndex
CREATE UNIQUE INDEX "FuelCardTxn_companyId_provider_txnId_key" ON "FuelCardTxn"("companyId", "provider", "txnId");

-- CreateIndex
CREATE INDEX "AdBluePurchase_companyId_idx" ON "AdBluePurchase"("companyId");

-- CreateIndex
CREATE INDEX "AdBlueDistribution_companyId_idx" ON "AdBlueDistribution"("companyId");

-- CreateIndex
CREATE INDEX "AdBlueEntry_vehicleId_entryDate_idx" ON "AdBlueEntry"("vehicleId", "entryDate");

-- CreateIndex
CREATE INDEX "AdBlueReturn_companyId_idx" ON "AdBlueReturn"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollComponent_companyId_code_key" ON "PayrollComponent"("companyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollTemplate_companyId_name_key" ON "PayrollTemplate"("companyId", "name");

-- CreateIndex
CREATE INDEX "SalaryAssignment_companyId_category_idx" ON "SalaryAssignment"("companyId", "category");

-- CreateIndex
CREATE INDEX "Payslip_companyId_year_month_idx" ON "Payslip"("companyId", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "Payslip_companyId_payslipNo_key" ON "Payslip"("companyId", "payslipNo");

-- CreateIndex
CREATE INDEX "DayBookEntry_companyId_entryDate_idx" ON "DayBookEntry"("companyId", "entryDate");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_companyId_name_key" ON "ExpenseCategory"("companyId", "name");

-- CreateIndex
CREATE INDEX "Expense_companyId_expenseDate_idx" ON "Expense"("companyId", "expenseDate");

-- CreateIndex
CREATE INDEX "Expense_categoryId_idx" ON "Expense"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_companyId_loanUid_key" ON "Loan"("companyId", "loanUid");

-- CreateIndex
CREATE INDEX "EmiSchedule_dueDate_status_idx" ON "EmiSchedule"("dueDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EmiSchedule_loanId_installmentNo_key" ON "EmiSchedule"("loanId", "installmentNo");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeAdvance_companyId_advanceRef_key" ON "EmployeeAdvance"("companyId", "advanceRef");

-- CreateIndex
CREATE INDEX "Vendor_companyId_vendorType_idx" ON "Vendor"("companyId", "vendorType");

-- CreateIndex
CREATE UNIQUE INDEX "TyreItem_companyId_brand_size_model_key" ON "TyreItem"("companyId", "brand", "size", "model");

-- CreateIndex
CREATE INDEX "Tyre_companyId_status_idx" ON "Tyre"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Tyre_companyId_tyreUid_key" ON "Tyre"("companyId", "tyreUid");

-- CreateIndex
CREATE INDEX "TyreDistribution_tyreId_idx" ON "TyreDistribution"("tyreId");

-- CreateIndex
CREATE INDEX "TyreAllocation_vehicleId_removedAt_idx" ON "TyreAllocation"("vehicleId", "removedAt");

-- CreateIndex
CREATE INDEX "TyreAllocation_tyreId_idx" ON "TyreAllocation"("tyreId");

-- CreateIndex
CREATE INDEX "TyreInspection_companyId_inspectDate_idx" ON "TyreInspection"("companyId", "inspectDate");

-- CreateIndex
CREATE UNIQUE INDEX "TyreScrap_tyreId_key" ON "TyreScrap"("tyreId");

-- CreateIndex
CREATE UNIQUE INDEX "MaintenanceBill_jobCardId_key" ON "MaintenanceBill"("jobCardId");

-- CreateIndex
CREATE INDEX "MaintenanceBill_companyId_entryDate_idx" ON "MaintenanceBill"("companyId", "entryDate");

-- CreateIndex
CREATE INDEX "MaintenanceBill_vehicleId_idx" ON "MaintenanceBill"("vehicleId");

-- CreateIndex
CREATE INDEX "PmRule_companyId_status_idx" ON "PmRule"("companyId", "status");

-- CreateIndex
CREATE INDEX "Incident_companyId_reportedOn_idx" ON "Incident"("companyId", "reportedOn");

-- CreateIndex
CREATE UNIQUE INDEX "JobCard_companyId_jobCardNo_key" ON "JobCard"("companyId", "jobCardNo");

-- CreateIndex
CREATE UNIQUE INDEX "Warranty_companyId_warrantyNo_key" ON "Warranty"("companyId", "warrantyNo");

-- CreateIndex
CREATE UNIQUE INDEX "Battery_companyId_serialNo_key" ON "Battery"("companyId", "serialNo");

-- CreateIndex
CREATE INDEX "GpsVendor_companyId_idx" ON "GpsVendor"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "GpsDevice_companyId_imei_key" ON "GpsDevice"("companyId", "imei");

-- CreateIndex
CREATE INDEX "GpsPosition_vehicleId_recordedAt_idx" ON "GpsPosition"("vehicleId", "recordedAt");

-- CreateIndex
CREATE INDEX "GpsPosition_deviceId_recordedAt_idx" ON "GpsPosition"("deviceId", "recordedAt");

-- CreateIndex
CREATE INDEX "GpsPosition_companyId_recordedAt_idx" ON "GpsPosition"("companyId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetPlan_companyId_year_month_name_key" ON "BudgetPlan"("companyId", "year", "month", "name");

-- CreateIndex
CREATE INDEX "BudgetRow_planId_idx" ON "BudgetRow"("planId");

-- CreateIndex
CREATE INDEX "ApprovalWorkflow_companyId_module_idx" ON "ApprovalWorkflow"("companyId", "module");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_workflowId_stepNo_key" ON "ApprovalStep"("workflowId", "stepNo");

-- CreateIndex
CREATE INDEX "ApprovalRequest_companyId_status_idx" ON "ApprovalRequest"("companyId", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_entityType_entityId_idx" ON "ApprovalRequest"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "Ticket_companyId_status_idx" ON "Ticket"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_companyId_ticketNo_key" ON "Ticket"("companyId", "ticketNo");

-- CreateIndex
CREATE INDEX "FormTemplate_companyId_event_idx" ON "FormTemplate"("companyId", "event");

-- CreateIndex
CREATE INDEX "FormSubmission_entityType_entityId_idx" ON "FormSubmission"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "AlertRule_companyId_key_key" ON "AlertRule"("companyId", "key");

-- CreateIndex
CREATE INDEX "Notification_companyId_userId_readAt_idx" ON "Notification"("companyId", "userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_companyId_dedupeKey_key" ON "Notification"("companyId", "dedupeKey");

-- CreateIndex
CREATE INDEX "NotificationDelivery_status_idx" ON "NotificationDelivery"("status");

-- CreateIndex
CREATE INDEX "CustomReport_companyId_idx" ON "CustomReport"("companyId");

-- CreateIndex
CREATE INDEX "Attachment_entityType_entityId_idx" ON "Attachment"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_companyId_entityType_entityId_idx" ON "AuditLog"("companyId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_companyId_createdAt_idx" ON "AuditLog"("companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserScope" ADD CONSTRAINT "UserScope_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserScope" ADD CONSTRAINT "UserScope_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserScope" ADD CONSTRAINT "UserScope_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserTableSetting" ADD CONSTRAINT "UserTableSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zone" ADD CONSTRAINT "Zone_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zone" ADD CONSTRAINT "Zone_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Site" ADD CONSTRAINT "Site_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "Zone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_defaultVehicleId_fkey" FOREIGN KEY ("defaultVehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_defaultDriverId_fkey" FOREIGN KEY ("defaultDriverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutePickupPoint" ADD CONSTRAINT "RoutePickupPoint_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractVehicle" ADD CONSTRAINT "ContractVehicle_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractVehicle" ADD CONSTRAINT "ContractVehicle_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractRoute" ADD CONSTRAINT "ContractRoute_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractRoute" ADD CONSTRAINT "ContractRoute_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehiclePermit" ADD CONSTRAINT "VehiclePermit_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrafficChallan" ADD CONSTRAINT "TrafficChallan_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverReference" ADD CONSTRAINT "DriverReference_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supervisor" ADD CONSTRAINT "Supervisor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupervisorSite" ADD CONSTRAINT "SupervisorSite_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Supervisor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupervisorSite" ADD CONSTRAINT "SupervisorSite_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Supervisor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteTemplate" ADD CONSTRAINT "RouteTemplate_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteTemplate" ADD CONSTRAINT "RouteTemplate_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteTemplate" ADD CONSTRAINT "RouteTemplate_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "RouteTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_assignedVehicleId_fkey" FOREIGN KEY ("assignedVehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_operatedVehicleId_fkey" FOREIGN KEY ("operatedVehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_assignedDriverId_fkey" FOREIGN KEY ("assignedDriverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_operatedDriverId_fkey" FOREIGN KEY ("operatedDriverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelStationSite" ADD CONSTRAINT "FuelStationSite_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "FuelStation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelStationSite" ADD CONSTRAINT "FuelStationSite_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bowser" ADD CONSTRAINT "Bowser_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BowserEntry" ADD CONSTRAINT "BowserEntry_bowserId_fkey" FOREIGN KEY ("bowserId") REFERENCES "Bowser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BowserEntry" ADD CONSTRAINT "BowserEntry_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "FuelStation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelEntry" ADD CONSTRAINT "FuelEntry_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "FuelStation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelEntry" ADD CONSTRAINT "FuelEntry_bowserId_fkey" FOREIGN KEY ("bowserId") REFERENCES "Bowser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelEntry" ADD CONSTRAINT "FuelEntry_fuelCardTxnId_fkey" FOREIGN KEY ("fuelCardTxnId") REFERENCES "FuelCardTxn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelEntry" ADD CONSTRAINT "FuelEntry_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelEntry" ADD CONSTRAINT "FuelEntry_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelEntry" ADD CONSTRAINT "FuelEntry_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelCardTxn" ADD CONSTRAINT "FuelCardTxn_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBlueDistribution" ADD CONSTRAINT "AdBlueDistribution_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBlueEntry" ADD CONSTRAINT "AdBlueEntry_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBlueEntry" ADD CONSTRAINT "AdBlueEntry_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBlueEntry" ADD CONSTRAINT "AdBlueEntry_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBlueReturn" ADD CONSTRAINT "AdBlueReturn_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollTemplateComponent" ADD CONSTRAINT "PayrollTemplateComponent_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "PayrollTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollTemplateComponent" ADD CONSTRAINT "PayrollTemplateComponent_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "PayrollComponent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAssignment" ADD CONSTRAINT "SalaryAssignment_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAssignment" ADD CONSTRAINT "SalaryAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAssignment" ADD CONSTRAINT "SalaryAssignment_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Supervisor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAssignment" ADD CONSTRAINT "SalaryAssignment_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "PayrollTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Supervisor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "PayrollTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayslipLine" ADD CONSTRAINT "PayslipLine_payslipId_fkey" FOREIGN KEY ("payslipId") REFERENCES "Payslip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DayBookEntry" ADD CONSTRAINT "DayBookEntry_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmiSchedule" ADD CONSTRAINT "EmiSchedule_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeAdvance" ADD CONSTRAINT "EmployeeAdvance_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeAdvance" ADD CONSTRAINT "EmployeeAdvance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvanceDeduction" ADD CONSTRAINT "AdvanceDeduction_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "EmployeeAdvance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvanceDeduction" ADD CONSTRAINT "AdvanceDeduction_payslipId_fkey" FOREIGN KEY ("payslipId") REFERENCES "Payslip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tyre" ADD CONSTRAINT "Tyre_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "TyreItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tyre" ADD CONSTRAINT "Tyre_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreDistribution" ADD CONSTRAINT "TyreDistribution_tyreId_fkey" FOREIGN KEY ("tyreId") REFERENCES "Tyre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreAllocation" ADD CONSTRAINT "TyreAllocation_tyreId_fkey" FOREIGN KEY ("tyreId") REFERENCES "Tyre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreAllocation" ADD CONSTRAINT "TyreAllocation_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreInspection" ADD CONSTRAINT "TyreInspection_tyreId_fkey" FOREIGN KEY ("tyreId") REFERENCES "Tyre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreInspection" ADD CONSTRAINT "TyreInspection_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreRetread" ADD CONSTRAINT "TyreRetread_tyreId_fkey" FOREIGN KEY ("tyreId") REFERENCES "Tyre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreRetread" ADD CONSTRAINT "TyreRetread_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreRetread" ADD CONSTRAINT "TyreRetread_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreScrap" ADD CONSTRAINT "TyreScrap_tyreId_fkey" FOREIGN KEY ("tyreId") REFERENCES "Tyre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TyreScrap" ADD CONSTRAINT "TyreScrap_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceBill" ADD CONSTRAINT "MaintenanceBill_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceBill" ADD CONSTRAINT "MaintenanceBill_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceBill" ADD CONSTRAINT "MaintenanceBill_jobCardId_fkey" FOREIGN KEY ("jobCardId") REFERENCES "JobCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceBillItem" ADD CONSTRAINT "MaintenanceBillItem_billId_fkey" FOREIGN KEY ("billId") REFERENCES "MaintenanceBill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PmRule" ADD CONSTRAINT "PmRule_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCard" ADD CONSTRAINT "JobCard_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCard" ADD CONSTRAINT "JobCard_pmRuleId_fkey" FOREIGN KEY ("pmRuleId") REFERENCES "PmRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCard" ADD CONSTRAINT "JobCard_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCard" ADD CONSTRAINT "JobCard_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCardItem" ADD CONSTRAINT "JobCardItem_jobCardId_fkey" FOREIGN KEY ("jobCardId") REFERENCES "JobCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warranty" ADD CONSTRAINT "Warranty_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarrantyClaim" ADD CONSTRAINT "WarrantyClaim_warrantyId_fkey" FOREIGN KEY ("warrantyId") REFERENCES "Warranty"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Battery" ADD CONSTRAINT "Battery_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Battery" ADD CONSTRAINT "Battery_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Battery" ADD CONSTRAINT "Battery_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Battery" ADD CONSTRAINT "Battery_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BatteryService" ADD CONSTRAINT "BatteryService_batteryId_fkey" FOREIGN KEY ("batteryId") REFERENCES "Battery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BatteryService" ADD CONSTRAINT "BatteryService_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsDevice" ADD CONSTRAINT "GpsDevice_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsDevice" ADD CONSTRAINT "GpsDevice_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "GpsVendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsPosition" ADD CONSTRAINT "GpsPosition_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "GpsDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsPosition" ADD CONSTRAINT "GpsPosition_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetRow" ADD CONSTRAINT "BudgetRow_planId_fkey" FOREIGN KEY ("planId") REFERENCES "BudgetPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetRow" ADD CONSTRAINT "BudgetRow_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetRow" ADD CONSTRAINT "BudgetRow_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetRow" ADD CONSTRAINT "BudgetRow_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalWorkflow" ADD CONSTRAINT "ApprovalWorkflow_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "ApprovalWorkflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "ApprovalWorkflow"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalAction" ADD CONSTRAINT "ApprovalAction_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ApprovalRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketComment" ADD CONSTRAINT "TicketComment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormSubmission" ADD CONSTRAINT "FormSubmission_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "FormTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
