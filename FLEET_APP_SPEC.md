# Tharai Fleet ERP — Functional Specification

Reference: modelled on the screens of the VM Fleets vendor portal that Tharai Travelss currently uses (captured 04-Dec-2026).
Build an ORIGINAL product with Tharai Travelss branding. Do not copy the VM Fleets name, logo or wording.

- Currency INR (₹, Indian digit grouping 30,40,000), timezone Asia/Kolkata, dates DD-MM-YYYY.
- Vehicle numbers are Indian format (TN 87 J 4497). Fuel: Diesel, Petrol, CNG, Electric.
- Business context: bus/coach operator running staff/college transport on sites and routes (contract KM billing, freeze KM, shifts).

---

## 0. Global UI & conventions

**Layout**
- Collapsible left sidebar: logo, search box, menu groups that expand to children, user/company card + version at the bottom.
- Top bar: page title, GPS/online status pill, notifications bell, profile menu.
- Breadcrumb on every page (Home / Module / Page).
- Primary colour blue (#1677ff family); soft pastel cards for KPI tiles. Fully responsive; mobile-friendly.

**Standard list page pattern** (used by most pages)
- KPI summary tiles across the top (counts / totals).
- Filter bar: Search, Date Range (start–end), Site/Route, module-specific selects, Limit (page size).
- Data table: S.No column first, Action column last (View / Edit / Delete / Deactivate), sticky header, horizontal scroll, column show/hide ("Table Settings"), pagination (50/page default).
- Primary action button top right ("Add …").
- Export to Excel / PDF on lists and reports; Bulk Upload (Excel template download + upload + validation preview) wherever listed.
- Active / Inactive split: deactivating moves a record to the "Inactive …" page with Inactive Date (and reason); it can be re-activated.

**Standard form pattern**
- Multi-step wizard with stepper where noted (e.g. Vehicle Details → Permits & Documents).
- Fields marked *(Mandatory)* or (Optional). Document attachments (jpg/png/pdf).
- "Add/Edit X" and "Bulk Upload" tabs at the top of add pages.

**Date-range quick filter** (dashboards): Today · Yesterday · This Week · This Month · This Year · Custom Date.

**Monthly grid pattern** ("Attendance / Calendar / Performance" pages)
- Rows = entity (vehicle / driver / employee / supervisor / tyre); columns = days 1..31 of the selected month (header "01 TUE") + summary columns.
- Each cell is colour-coded with a legend ("Color Codes") and clickable to view/edit that day.
- Month picker, Search, optional Site/Route or Branch filter, Print / Export.

**Calendar "Plot" pattern**: full calendar (Month / Week / Day views, Today button) showing per-day counts by status.

---

## 1. Dashboard  `/dashboard`
Date-range quick filter. Sections:
1. **Fleet Utilization Overview** – 4 tiles, each with Total, progress bar, Operated vs Non-Operated, Excel download: Vehicle Utilization, Trip Completion, Driver Deployment, Site Deployment.
2. **Expenses Overview** – Overall, Fuel, Loan, Tyre expenses: Total, Paid vs Not Paid.
3. **Attendance Overview** – Employee, Supervisor, Driver: present/total, %, Present, Absent.
4. **Performance Overview** – Site, Vehicle, Driver performance: x / y and %.
5. **Alerts Overview** – Critical count & Total; tiles: Vehicle Docs Expiry, Driver Docs Expiry, Maintenance, Tyre, EMI–Vehicle, EMI–Employee, GPS, Tickets.
6. **Trip Volume Trends** – last 7 days chart (Total vs Completed trips).
7. **Expense Breakdown** – by category chart.
8. **Top 5 Sites / Drivers / Vehicles by distance** – ranked lists (trips, km).

## 2. Vehicle Management
- **Active Vehicles** – tiles: Active, Inactive, Total, Road Tax Expiry, Permit Expiry, Insurance Expiry, Fitness Expiry, Pollution Expiry. Columns: Registration No, Enrolled Date, Site/Route, Target Mileage, Road Tax Expiry, Fitness Expiry, Pollution Expiry, Insurance Expiry, National Permit Expiry, Permit Expiry, Last Parivahan Update, Other Permit, Vehicle Type, Brand, Model, Age, Ownership Type, Operation Type, Vehicle Length, Registration Date, Status, Action. Expiry dates colour-coded (expired / ≤30 days / OK).
- **Add Vehicle** (2 steps + Bulk Upload). "Fetch Vehicle Details" by registration no (pluggable RC/Vahan API – stub it).
  - Step 1 Vehicle Details: Registration No*, Registration Date, Vehicle Type*, Fuel Type*, Ownership Type, Operation Type, Brand, Model, Engine No, AC/Non-AC, Chassis No, Emission Norms, Manufactured Year, Body Type, RTO Name, Cylinders, Colour, NOC, Seat Capacity, Total Seater, Total Sleeper, Owner Count, Tank Capacity, No of Wheels, No of Stepney, Target Mileage (km/L), Mileage Factor, Vehicle Length, Owner Name, Father Name, Owner Present/Permanent Address, Insurance Company, Insurance Issued/Expiry, Is Financed? (Y/N) + Financier Name.
  - Step 2 Permits & Documents: Road Tax Paid/Expiry, Fitness Issued/Expiry, Permit Number, Pollution Cert No + Issued/Expiry, National Permit No, Issued By, AITP Date, Authorization Expiry, Green Tax Expiry, Temp Permit Expiry, Border Tax Expiry; "Add Permit" (repeatable other permits) with file Attach/Delete.
- **Vehicle Traffic Fines** – tiles: Total Challans, Pending, Paid, Total Amount. Vehicle verification (Vehicle No / Chassis / Engine → Verify), "Sync Challans" (pluggable e-challan API – stub), Calendar View. Columns: Challan No, Vehicle No, Challan Date, Violator, DL/RC, Status, Amount, Payment Source, Offence, Print.
- **Vehicle Attendance** – monthly grid; statuses: Operated, Mechanic Shed, Break Down, Others, Halt, No Entry; summary Operated / Non Operated. List View & Calendar View toggle.
- **Vehicle Attendance Plot** – calendar plot.
- **Vehicle Performance** – monthly grid (Operated / Non Operated / No Entry) + Operated Days, Non Operated Days, Total Trips, Total KM.
- **Inactive Vehicles** – same as Active + Inactive Date.

## 3. Driver Management
- **Active Drivers** – tiles: Total, Active, Inactive, License/Badge/PVC/BGV/Medical Expiring. Columns: Unique ID, Driver ID, Name, Mobile, Date of Joining, DOB, Email, Location, Badge Expiry, PVC Expiry, BGV Expiry, Enrolled Date, Status, Action. "Auto Renew" action.
- **Add New Driver** – tabs: Add/Edit, Bulk Upload, Auto Verify; sections Driver, Documents, Bank Details. "Fetch Driver Details" by License No + DOB (pluggable Sarathi API – stub). Fields: Profile Picture, Full Name*, Driver ID (auto-generate or manual), Father/Mother Name, Gender*, Mobile*, Alternate Mobile, Date of Joining, Email, Blood Group, Permanent Address + Pin, Temporary Address + Pin, License RTO Code/Name/State, License (TR) Issue/Expiry, License (NT) Issue/Expiry, Badge No/Issued/Expiry, Salary Type, Salary, ESI, EPF UAN, references ("Add Reference"), document uploads (License, Aadhaar, PVC, BGV, Medical), bank account details.
- **Driver Attendance** – monthly grid; codes P, A, HD (half day), PL (paid leave), WO (weekend), H (holiday), No Entry, Not Joined/Relieved; summary Present, Paid Leaves, Half Days, Absent, Advance Amount; Site/Route filter.
- **Driver Attendance Plot** – calendar plot + Bulk Upload Attendance.
- **Driver Performance** – monthly grid + Present, Absent, Total Trips, Total KM.
- **Live Tracking** – left list of drivers (online/offline, phone, last updated, location) + live map (Leaflet/OpenStreetMap); positions from GPS device feed or driver mobile app.
- **Add Supporting Staff** (helpers/cleaners/attenders) – Name, Job Role, Address, Contact.
- **Inactive Drivers**.

## 4. Trip Management
Trip entity: Date, Site, Route Name, Route Code, Assigned Vehicle, Operated Vehicle, Assigned Driver, Operated Driver, Scheduled Start/End date-time, Status, Shift Type (General/GN, shift codes), Freezed KM, Trip Type (Pickup/Drop), Total Billing KM, Odometer KM (start/end), GPS/Map-matched KM, Starting Point, Ending Point, Tolls Crossed, Escort Trip (Y/N), Created By, Approved/Rejected.
- **Dashboard** – date-range filter + Site/Vehicle/Operator filters, period comparison vs previous period; KPIs: Total Trips, Total KM, GPS KM, Operated / Not Operated Vehicles, Operator / Not Operator count, Completed; charts: Site & Department trip volume (Area/Bar/Line toggle), GPS tracking accuracy; tables: Top Vehicles by KM (trips, total KM, GPS KM), Recent Trips. Export.
- **Trip List** – tiles: Total Trips, Total KM, Vehicle Operators, Vehicles Without Operators; filters Ride Status, Site/Route, Date Range; Add Trip.
- **Daily Planning** – trips for a date grouped by shift (expand/collapse groups, Unassigned group); toggle Operated / Not Operated; assign vehicle & driver inline; Table Settings; Export.
- **Schedule Trip** – create single or recurring trips from route templates.
- **Trip Calendar** – monthly grid per vehicle; statuses: Operated (Trips Ended), Operated No Driver, Mechanic Shed, Document Issue, Not Inspected, No Trips, Blocked, Break Down, Others, Halt, No Activity; summary Trips Entered, Total KM, Trip Count.
- **Master Trip Sheet** – route templates (Name, Site/Route, Created At); Data Template, Schedule Template, Bulk Upload, Add New.

## 5. Fuel Management
- **Dashboard** – date filter; KPIs: Total Fuel Consumed (L, fill-ups), Total Fuel Cost (avg ₹/L), Avg Fleet Mileage (km/L, total km), per fuel type (Diesel/Petrol/CNG/Electric qty+₹), Bowser Stock (balance, used); Fuel Provider analysis (BPCL / Indian Oil / HPCL: qty, cost, manual vs auto); recent fill-ups table (Date, Vehicle, Driver, Fuel, Qty, Rate, Cost, Odo, Mileage, Provider).
- **Mileage Report** – summary tiles (Total Distance, Fuel Consumed, Fuel Cost, Trip Count) + monthly grid per vehicle + Target Mileage, Avg Mileage, Overall Mileage, Fuel Qty, Total Cost, Total KM, Trips.
- **Fuel Calendar** – monthly grid (Trips and Fuel / Trips / Fuel / No Activity) + Fuel Count, Fuel Qty, Travelled KM, Trip Count.
- **Fuel Entry (To Vehicle)** – tiles per fuel type (qty, ₹) + Remaining Amount (partial payments). Filters: Date, Site, Station, Fuel Source (Station / Bowser / Fuel card), Entry Type (Manual/Auto), Fuel Type, Payment Status. Columns: Fuel Source, Station, Date, Vehicle, Driver, Site, Fuel Type, Odometer, Qty, Cost, Remaining Amount, Payment Status. Auto-calc mileage from previous odometer.
- **Fuel Entry (To Bowser)** – bowser (fuel tanker) stock in; Petrol/Diesel totals & balance litres. Columns: Date, Bowser Vehicle, Station, Fuel Type, Qty, Cost, Remaining Amount, Payment Status. Vehicle fills from bowser reduce bowser stock.
- **Fuel Station** – Name, Supplier Name, Address, Contact, Assigned Sites.
- **BPCL (fuel card transactions)** – Transaction Date, Product, Qty, Rate, Amount, Vehicle, Station, Location, Wallet, Wallet Balance, Txn ID; Export; import via CSV (API integration later).

## 6. AdBlue Management (stock flow: purchase → site distribution → vehicle → returns)
- **Purchase** – tiles Total / Distributed / Remaining litres; Date, Purchase From, AdBlue Maker, Invoice No, Litres, Status.
- **Distribution** – Site, Date, Maker, No. of Containers, Litres, Handover By.
- **Entry (To Vehicle)** – Date, Site, Vehicle, Driver, Odometer, Litres, Refill Date, KM since last refill.
- **Return Record** – Site, Return Date, Maker, Containers, Litres, Return By, Return To, Amount.

## 7. Employee Management (office staff)
- **Active Employees** – tiles Total/Active/Inactive; filters Salary Type, Branch, Date, Designation. Columns: Unique ID, Employee ID, Name, Phone, DOJ, DOB, Experience, Category, Branch, Department, Designation, Email, Status.
- **Add Employee** – single or Import Multiple; 3 steps: Personal (Name*, DOB*, Phone*, Secondary Mobile, Email, Gender*, Qualification, Degree, Emergency Contact, Spouse/Father/Mother Name, Blood Group, Address, Country/State/City, Aadhaar), Employment (DOJ, Branch, Department, Designation, Category, Salary Type…), Financial (salary, bank, PF/ESI).
- **Employee Attendance** – monthly grid (P/A/HD/PL/WO/H) + Present, Half, Weekend, Holiday, Paid Leave; Branch filter; Print.
- **Employee Attendance Plot**, **Inactive Employees** (Inactive Date, Relieved Date, Summary).

## 8. Payroll Management
- **Payroll Components** – Name, Code, Category (Earning / Deduction / Employer contribution), Method (Fixed, Formula, Attendance-based, Trip/KM-based, Slab), Formula, Order, Active; "Seed Defaults" (Basic, DA, HRA, Bata, Trip allowance, PF, ESI, Advance recovery…).
- **Payroll Templates** – Template Name, For (Driver/Employee/Supervisor), Daily Rate Basis (22 / 26 / actual working days), Payroll Cycle Window, Components, Holiday Pay, Active.
- **Run Payroll** – tabs: Individual, Bulk Generation, Assign Salary Template, History & Monthly Reports. Inputs: Category, Person, Cycle Mode (Calendar month / Custom range), Month, Year, Template, Working-days override, Holiday calculation (paid/unpaid), overwrite flag → Preview Calculation → Generate & Save; payslip PDF. Pulls attendance, trips/KM and advance deductions automatically.

## 9. Day Book Entry (cash book)
Tiles: Opening Balance, Total Credits, Total Debits, Closing Balance. Filters: type (Credit/Debit), category, date. Views: Day-wise Statement and Detailed Ledger. New Entry, Bulk Upload, Add/Set Opening balance, Excel & PDF export.

## 10. Expenses Management
User-defined expense categories in a left/top tab list (e.g. Tinkering & Painting, Electrical, Driver Expense, Battery, Services, RTO, Others…) with Add Category & Sort Categories. Per category list: Expense Date, Vehicle, Expense Type, Driver, Site, Amount, Remaining Amount, Remarks, Approved By, Bill Upload Status, Payment Status. Add Expense (with bill upload), Bulk Upload, bulk Change Payment Status, Delete Selected. Expenses can go through Approval Workflows.

## 11. Site Management
- **Site Dashboard** – site selector; tiles with period comparison: Total Vehicles, Drivers, Fuel Consumed, Fuel Cost…; vehicle table: Registration, Type, Brand, Model, Mfg Year, Non-Operated Days, Operated Days, Trip Count, Total KM, Status.
- **Sites** – Site Name, Site Code, Location (map pin), linked Zone/Branch.

## 12. Zone Management
Hierarchy: **Branch → Zone → Site → Route → Vehicle/Driver.**
- **Zone Analytics** – hierarchy tree navigation + scope filters (Branch, Zone, Site, Route, Date); charts Income vs Expense, Budget vs Expense, Net Profit, Margin %; table per zone: Branches, Sites, Routes, Vehicles, Drivers, Budget, Income, Expenses, Budget Util %, Net Profit, Profit %; drill-down tabs: Fuel, Tyre, Maintenance, Other expenses, Trip details. Quick-add buttons for each level. Export.
- **Zone List** – Zone ID, Name, City, Radius, Brand (client), Sites count, Status.

## 13. Loan Management
- **Loan Dashboard** – EMI analytics: due this period, paid, overdue, outstanding; charts.
- **Active Loans** – Loan UID, Loan Type, Reference ID, Loan For (vehicle/other), Vehicle Type, Seater, Site/Route, Total Loan, Outstanding, Interest %, Tenure (months/years), Start/End Date, EMI Amount, Due Date, Total EMIs, Paid, Pending, Last EMI, Banker, Account No, Remarks, Status. Auto-generated EMI schedule; mark EMI paid; Compare Loans; Bulk Delete; Vehicle Loan Mapping tab (mapped vs not mapped vehicles).
- **Employee Advances** – Advance Ref, Employee, Type, Request/Approval Date, Approved By, Amount, Recovery Start, Monthly Deduction, Installments, Completed, Recovered, Outstanding, Expected Closure, Last Deduction, Payment Mode. Feeds payroll deductions.

## 14. Tyre Management (lifecycle: purchase → distribute → allot to vehicle position → rotate/inspect → retread → scrap)
- **Dashboard** – KPIs Total, In Use, In Stock, Retreaded, Scrapped; status trend (6 months), cost trend, tread-wear condition breakdown, cost/KM loss-benefit, Top 5 tyre cost by vehicle (cost, cost/km, km run), allocation by position, stock summary by size, recent retreads & scraps, vendor invoices & pending amounts.
- **Calendar View** – monthly inspection grid (Good / Fair / Poor / Critical / No Inspection) + inspections, cost, avg tread mm, avg PSI.
- **Purchase** – Tyre ID, Purchase Date, Tyre Number, Inventory Item (brand/size/model), Invoice, Target KM, Tread mm, Price, Status; Bulk Upload.
- **Distribution** – single/bulk; level (Zone/Site/Route), Handover Date/By/To, Reason, Notes; history table.
- **Allocation** – Tyre, Allotment Date, Vehicle, Position (axle diagram: FL, FR, RLO, RLI, RRI, RRO, Stepney), Fitment KM, Notes.
- **Retreading** – Sent Date, Tyre/Vehicle, Retread Company, Status, Received Date, Cost.
- **Scrap** – Scrap Date, Tyre, Vehicle, Run KM, Scrap KM, Scrap Value, Notes; totals.
- **Status Maintenance** – running KM per tyre, inspections (tread, pressure), rotation history.

## 15. Maintenance Management
- **Dashboard** – filters Vehicle Group, Maintenance Type; KPIs Total / Preventive / Corrective cost vs last month; tables: upcoming services (Due KM), breakdowns, recurring issues, downtime %, parts replacements & cost, accidents, activity log. Export.
- **Maintenance Entry** – bill entry: Date, Bill No/Date, Vendor*, Workshop, Vehicle*, Odometer, line items (part/service, qty, rate, amount), Payment Type*, Payment Status*, Total, Paid*, Balance Due, Txn Date/Ref, Remarks; history (overall & per vehicle).
- **Preventive Maintenance** – PM rules per vehicle: Service, Interval KM, Interval Days, Last Service KM, Current KM, Next Due KM/Date, Status; tiles; Bulk Upload.
- **Predictive & Breakdown** – incidents: Vehicle, Nature (Predictive/Breakdown), Severity, Machine State, Issue, Reported On, Location, Attachments, Status.
- **Job Cards** – Job Card No, Vehicle, Source (PM / Breakdown / Manual), Service/Issue, Start Date, Odometer, Workshop, Status (Open → In Progress → Completed → Closed), parts & labour.
- **Warranty Management** – Warranty No, Vehicle, Type, Provider, Start, End, Coverage KM, Status; Claims (Claim No, Date, Amount, Approved); expiring warranties.

## 16. Battery Management
- **Dashboard** – overview, health, stock & warranty, financials, service/replacement health, daily activity, recent purchases, top brands.
- **Purchase / Active / Inactive** – Vehicle No, Type, Site, Purchase Date, Invoice, Brand, Model, Serial No, Vendor, Cost, GST, Total, Warranty Months/Expiry/Status, Last Service, Next Service Due, Installation Date, Odometer, Remarks, Battery Status, Payment Status.
- **Add Battery** – Brand*, Model*, Serial*, Type, Capacity (Ah), Voltage, Colour, Purchase Date*, Vendor*, Invoice*, Cost*, GST, Total, Warranty Months*/Start*/End*, Installation Date, Vehicle, Odometer, Driver, Site, Approved By, Notes, File.
- **Service & Replacement** – Vehicle, Serial, Date, Type, Details, Cost, Done By.

## 17. Report Management (all: Search, Date Range, Excel/PDF export)
- Profit & Loss (per vehicle): Total KM, Fuel Qty, Fuel / Battery / Tyre / Mechanical / RTO / Other expenses, EMI, Total Expenses, Total Income, Profit/Loss, Odometer KM, GPS KM, Difference KM.
- Fuel Report; Tripsheet Report (Trip Id, Pickup/Drop, Site, Vehicle, Driver, Billable KM, Odometer KM, Map-matched KM, Tolls, Escort, Start/End Odo, Created, Approved/Rejected); Mechanical, RTO, Others, Battery & Tyre Expenses reports; Supervisor Attendance (In/Out time, duration, in/out address); Tyre Purchase; Battery Purchase; Driver Report; Site Report.

## 18. Custom Report
- Saved custom reports list (View).
- **Table Creator Template** – user designs a report schema: pick Module (Trips, Fuel, Expenses…), fields, filters, grouping; vertical/horizontal views.

## 19. GPS Management
- **Active GPS** – tiles Total, Online, Offline, Monthly Rental; Vehicle, Vendor, Model, SIM, IMEI, Plan Start/End, Install Date, Status, Live Data.
- **Add GPS** – Vehicle, Vendor, Model, SIM, IMEI, Payment Type (Monthly/One-time), Amount, Plan Start/End, Installation Date, Status; Bulk Upload.
- **GPS Vendors** – Name, GST, Seller Name/Phone/Email/Address, Start Date, Status.
- Design a GPS ingestion adapter (HTTP push/pull per vendor) storing positions; used by Live Tracking & GPS KM.

## 20. Supervisors
Active / Inactive list (Name, Email, Phone, DOB, Site, Created, Status); Attendance grid (Present / No Entry) with geo-fenced check-in/out; Add Supervisor (Name, Email, DOB, Phone, Password, Supervisor Range in metres for geofence, Sites (multi), Address, Emergency contacts ×3, Blood Group). Supervisors use a mobile web view to enter trips, fuel, expenses and attendance for their sites.

## 21. Branch Management
Active / Inactive lists with tiles (counts, rent totals). Add Branch (2 steps): Office (Type, Name, Office No, Floors, Rooms, Sq Ft, Address, Country/State/City/Pin), Owner (Name, Mobile, Email, Address, Aadhaar, PAN, GST), Rent Agreement (Type, Start, End, Rent, upload), Bank details.

## 22. Contractor Management (client contracts)
- **Contracts** – tiles Total, Active, Vehicles Assigned, Base Monthly Value, Configured KM, Routes; contract: client, Site/Zone, vehicles & routes, fuel model (client-paid / included / fuel revision), base rent, KM limit, extra-KM rate, extra-hour rate, validity, status.
- **Routes** – Route Code, Name, Effective Date, Pickup Points (ordered), Drop Place, Vehicle, Driver, Shift, Rotation.
- **Manage Bank** – company bank accounts (Bank, Account, IFSC, Opening Balance).

## 23. Budget Management
- **Fleet Budget Matrix** – per route/vehicle planning grid with column groups: Route & Asset profile; Operating days & KM (freeze KM, days, billing KM, limit KM, extra KM); Billing & revenue (rent, extra KM amt, extra hrs, fuel revision, toll, total); Target margin by zone (7/9/10/12/15%); Fuel & mileage; Maintenance & spares; Crew salary; Fixed overheads & statutory; Budget output; Actuals. Save Plan, Import/Export Excel, Recalculate, Sync from live data.
- **Budget Comparison** – Budget vs Actual by Zone/Branch/Site/Route/Vehicle; revenue, cost, profit variance, realised margin, cost/KM, RAG status (green/amber/red); current month or 3-month rolling; drill-down.
- **Budget Analytics** – loss-making units, leakage analytics, zone rollups.

## 24. Approval Management
- **Workflows** – define per Module (Expense, Fuel, Trip, Advance, Maintenance…) and Site: ordered steps with approver role/user, thresholds.
- **Pending Approvals** – Module, Event, Type, Progress, Submitted By, Current Step, Created; Approve / Reject with comment.
- **History** – requests I submitted / responses I gave.

## 25. Issue Management
- **Create Ticket** – classification (Fleet Operational Incident / Software Issue), incident type, Vehicle, Driver, Route/Shift, Location, Subject, Date-time, Description, Cause, Responsible person, Priority, attachments.
- **Ticket Management** – Ticket ID, Report For, User, Issue Type, Subject, Category, Workflow Stage, Attachments, Created, Closed, Status; tabs Technical Issues / Complaints; Management Summary.

## 26. Role Management
Users with roles (Admin, Manager, Accountant, Supervisor, custom). Name, Email, Phone, DOB, Role, Status. Role editor = permission matrix per module/page × (View, Add, Edit, Delete, Export, Approve), plus site/branch data scoping.

## 27. Form Creator
Drag-and-drop custom form templates attached to events: Trip Start/Live/End/Completion, Expense, Fuel. Field types: text, number, date, select, checkbox, photo, signature, GPS location. Active/Inactive; supervisors/drivers fill them in the mobile view.

## 28. Alert Management
Alert groups: Document Expiry (vehicle & driver docs), Tyre, Loan EMI, Maintenance, Battery, Vehicle Age, Attendance, Birthday, Tasks. Per alert: enable SMS / Email / WhatsApp, Repeat, Days Before, recipient numbers & emails (comma-separated), age threshold (years). Daily scheduler evaluates rules, writes in-app notifications (bell) and sends via pluggable SMS / email / WhatsApp providers.

---

## Data model (core entities)
Company, Branch, Zone, Site, Route (pickup points), Client/Contract, Vehicle (+ documents/permits), Driver (+ documents, bank, references), SupportStaff, Employee, Supervisor, User/Role/Permission, Trip (+ odometer, GPS KM), RouteTemplate, Attendance (vehicle/driver/employee/supervisor, per day with status code), FuelStation, FuelEntry, Bowser & BowserEntry, FuelCardTxn, AdBlue (purchase/distribution/vehicle entry/return), ExpenseCategory & Expense, DayBookEntry, Loan & EmiSchedule, EmployeeAdvance, Tyre (+ purchase, distribution, allotment, inspection, retread, scrap), MaintenanceBill & items, PMRule, Incident, JobCard, Warranty & Claim, Battery (+ service), GPSVendor, GPSDevice, GPSPosition, TrafficChallan, Budget plan rows, ApprovalWorkflow/Request/Step, Ticket, FormTemplate & FormSubmission, AlertRule & Notification, AuditLog, Attachment.
All tables: company_id (multi-tenant ready), created_by/updated_by, timestamps, soft delete.
