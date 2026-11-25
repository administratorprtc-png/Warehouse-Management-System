| Use Case ID | Use Case Name | User (Operator) | Administrator | Description / Relationship |
| --- | --- | :---: | :---: | --- |
| UC-01 | Login | X | X | Authenticates both staff and administrators into the system. |
| UC-02 | Register or Sign Up | X | — | Allows new operators to register an account with NIK and credentials. |
| UC-03 | Approve User Registration | — | X | Allows admin to review, approve, or reject pending user accounts. |
| UC-04 | Select Transaction Type | X | — | Staff dashboard menu to choose between IN, MOVE, or OUT flows. |
| UC-05 | Perform Stock In Transaction | X | — | Handles receiving and stocking inventory into specific locators. |
| UC-06 | Perform Stock Move Transaction | X | — | Handles internal warehouse relocation between physical locators. |
| UC-07 | Perform Stock Out Transaction | X | — | Handles batch outbound picking and stock dispatching. |
| UC-08 | Select Destination Locator | X | — | Defines target rack/shelf for incoming goods (Stock In). |
| UC-09 | Select Source & Destination Locators | X | — | Defines origin and target locators for internal transfers (Stock Move). |
| UC-10 | Scan Item Barcode / QR Code | X | — | Optical scanning using mobile camera or hardware wedge scanner. |
| UC-11 | Validate Item & Check Duplicate Unique ID | System | System | `<<include>>` Ensures unique item ID has not already been processed. |
| UC-12 | Validate Expiry Date (MD) | System | System | `<<include>>` Parses MMDD date suffix and flags expired inventory. |
| UC-13 | Display Duplicate / Format Error Alert | System | System | `<<extend>>` Triggers audio/visual alerts when scanning invalid items. |
| UC-14 | Submit Batch Transaction | X | — | Final confirmation to write all verified queue items to the database. |