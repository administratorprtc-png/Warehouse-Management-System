# Flowchart Action Table

| No | Action Name | Description |
|----|-------------|-------------|
| 1 | User Login | The user initiates the process by entering their credentials to log in to the system. |
| 2 | Account Exists? | The system checks whether the user's account already exists in the database. If **Yes**, the user proceeds to Select Transaction. If **No**, the user is directed to Sign In. |
| 3 | Sign In | New users are prompted to register or sign in to create an account in the system. |
| 4 | Approve Request | The sign-in or registration request is reviewed and approved before the user is granted access. |
| 5 | Select Transaction | The user selects the type of warehouse transaction they want to perform (e.g., In, Out, or Move). |
| 6 | Transaction Type? | The system determines the transaction type selected by the user. If **In or Move**, the flow continues to determine locators. If **Out**, the flow goes directly to scanning the item code. |
| 7 | Determine Source & Destination Locators | For **In or Move** transactions, the user specifies the source and destination storage locations (locators) within the warehouse. |
| 8 | Scan Item Code | The user scans the barcode or QR code of the item involved in the transaction to identify it in the system. This step applies to both **In/Move** and **Out** transaction paths. |
| 9 | Valid Expiry Date? | For **Out** transactions, the system checks whether the item's expiry date is still valid. If **No**, a warning status is assigned. If **Yes**, the flow proceeds to data update. |
| 10 | Assign Warning Status | If the item's expiry date is invalid or expired, the system assigns a warning status to flag the item before proceeding to data update. |
| 11 | Valid Item & Available Capacity? | For **In or Move** transactions, the system validates whether the scanned item is recognized and whether the destination locator has sufficient capacity. If **Yes**, data is updated. If **No**, an error is displayed. |
| 12 | Display Error & Recommend Alternative Locator | If the item is invalid or the locator is at full capacity, the system displays an error message and suggests an alternative storage location. The user is redirected back to Select Transaction. |
| 13 | Data Update | The system records and updates the inventory data based on the completed transaction (In, Out, or Move), finalizing the warehouse operation. |
| — | End | The transaction process is complete and the system returns to an idle state. |
