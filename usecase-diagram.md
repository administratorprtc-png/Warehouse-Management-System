# Use Case Diagram — Warehouse Management System

## Actors

| Actor | Description |
|-------|-------------|
| **User** | Warehouse operator who performs stock transactions (In, Out, Move). |
| **Admin** | System administrator who approves new user registration requests. |
| **System** | The application that validates data, updates inventory, and displays messages automatically. |

---

## Use Cases

| No | Use Case ID | Use Case Name | Actor(s) | Description |
|----|-------------|---------------|----------|-------------|
| 1 | UC-01 | Login | User | User enters credentials to access the system. |
| 2 | UC-02 | Register / Sign In | User | New users submit a registration or sign-in request to get system access. |
| 3 | UC-03 | Approve User Request | Admin | Admin reviews and approves the new user's access request. |
| 4 | UC-04 | Select Transaction Type | User | User selects which type of transaction to perform: In, Out, or Move. |
| 5 | UC-05 | Perform Stock In Transaction | User, System | User records incoming stock into a warehouse locator. |
| 6 | UC-06 | Perform Stock Out Transaction | User, System | User records outgoing stock from the warehouse. |
| 7 | UC-07 | Perform Stock Move Transaction | User, System | User moves stock from one locator to another within the warehouse. |
| 8 | UC-08 | Determine Source & Destination Locators | User | For In or Move transactions, user specifies the source and/or destination storage locations. |
| 9 | UC-09 | Scan Item QR Code | User | User scans the item's QR code to identify it in the system. Applies to all transaction types. |
| 10 | UC-10 | Validate Item & Available Capacity | System | System checks whether the scanned item is valid and whether the destination locator has enough capacity (In/Move only). |
| 11 | UC-11 | Display Error & Recommend Alternative Locator | System | If the item is invalid or the locator is full, the system shows an error and suggests an alternative locator. |
| 12 | UC-12 | Validate Expiry Date | System | For Out transactions, system checks if the item's expiry date is still valid. |
| 13 | UC-13 | Assign Warning Status | System | If the item is expired or near expiry, the system flags it with a warning status before continuing. |
| 14 | UC-14 | Update Inventory Data | System | System records and updates the inventory based on the completed transaction. |

---

## Diagram (Mermaid)

```mermaid
flowchart LR
    User(["👤 User"])
    Admin(["👤 Admin"])
    System(["⚙️ System"])

    subgraph SystemBoundary["Warehouse Management System"]
        UC01["UC-01\nLogin"]
        UC02["UC-02\nRegister / Sign In"]
        UC03["UC-03\nApprove User Request"]
        UC04["UC-04\nSelect Transaction Type"]
        UC05["UC-05\nPerform Stock In"]
        UC06["UC-06\nPerform Stock Out"]
        UC07["UC-07\nPerform Stock Move"]
        UC08["UC-08\nDetermine Source &\nDestination Locators"]
        UC09["UC-09\nScan Item QR Code"]
        UC10["UC-10\nValidate Item &\nAvailable Capacity"]
        UC11["UC-11\nDisplay Error &\nRecommend Alternative Locator"]
        UC12["UC-12\nValidate Expiry Date"]
        UC13["UC-13\nAssign Warning Status"]
        UC14["UC-14\nUpdate Inventory Data"]
    end

    %% User associations
    User --> UC01
    User --> UC02
    User --> UC04
    User --> UC05
    User --> UC06
    User --> UC07
    User --> UC08
    User --> UC09

    %% Admin associations
    Admin --> UC03

    %% System associations
    System --> UC10
    System --> UC11
    System --> UC12
    System --> UC13
    System --> UC14

    %% Include / Extend relationships
    UC04 -->|"«include»"| UC05
    UC04 -->|"«include»"| UC06
    UC04 -->|"«include»"| UC07

    UC05 -->|"«include»"| UC08
    UC05 -->|"«include»"| UC09
    UC07 -->|"«include»"| UC08
    UC07 -->|"«include»"| UC09
    UC06 -->|"«include»"| UC09

    UC05 -->|"«include»"| UC10
    UC07 -->|"«include»"| UC10
    UC10 -->|"«extend»"| UC11

    UC06 -->|"«include»"| UC12
    UC12 -->|"«extend»"| UC13

    UC05 -->|"«include»"| UC14
    UC06 -->|"«include»"| UC14
    UC07 -->|"«include»"| UC14

    UC02 -->|"«include»"| UC03
```

---

## Relationships Summary

| Relationship | Type | Description |
|---|---|---|
| UC-04 → UC-05 / UC-06 / UC-07 | «include» | Selecting a transaction type always leads to one of the three transaction use cases. |
| UC-05, UC-07 → UC-08 | «include» | In and Move transactions always require determining locators. |
| UC-05, UC-06, UC-07 → UC-09 | «include» | All transaction types always require scanning the item QR code. |
| UC-05, UC-07 → UC-10 | «include» | In and Move transactions always trigger item and capacity validation. |
| UC-10 → UC-11 | «extend» | Error display only occurs when validation fails. |
| UC-06 → UC-12 | «include» | Out transactions always check the item expiry date. |
| UC-12 → UC-13 | «extend» | Warning status is only assigned when the expiry date is invalid. |
| UC-05, UC-06, UC-07 → UC-14 | «include» | All successful transactions end with a data update. |
| UC-02 → UC-03 | «include» | A new user registration always requires admin approval. |

