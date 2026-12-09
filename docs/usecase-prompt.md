# Prompt: Generate Use Case Diagram — Warehouse Management System

---

## Prompt (for AI / PlantUML / Draw.io)

```
Create a UML Use Case Diagram for a Warehouse Management System with the following specifications:

---

ACTORS:
1. User – Warehouse operator who performs stock transactions.
2. Admin – System administrator who approves new user registrations.
3. System – The application that handles validation and data updates automatically.

---

USE CASES (inside the system boundary labeled "Warehouse Management System"):

UC-01 : Login
UC-02 : Register / Sign In
UC-03 : Approve User Request
UC-04 : Select Transaction Type
UC-05 : Perform Stock In Transaction
UC-06 : Perform Stock Out Transaction
UC-07 : Perform Stock Move Transaction
UC-08 : Determine Source & Destination Locators
UC-09 : Scan Item QR Code
UC-10 : Validate Item & Available Capacity
UC-11 : Display Error & Recommend Alternative Locator
UC-12 : Validate Expiry Date
UC-13 : Assign Warning Status
UC-14 : Update Inventory Data

---

ACTOR → USE CASE ASSOCIATIONS:

User     → UC-01, UC-02, UC-04, UC-05, UC-06, UC-07, UC-08, UC-09
Admin    → UC-03
System   → UC-10, UC-11, UC-12, UC-13, UC-14

---

RELATIONSHIPS:

«include»:
- UC-02 includes UC-03   (registration always needs admin approval)
- UC-04 includes UC-05   (selecting In leads to Stock In)
- UC-04 includes UC-06   (selecting Out leads to Stock Out)
- UC-04 includes UC-07   (selecting Move leads to Stock Move)
- UC-05 includes UC-08   (Stock In requires locator determination)
- UC-07 includes UC-08   (Stock Move requires locator determination)
- UC-05 includes UC-09   (Stock In requires QR code scan)
- UC-06 includes UC-09   (Stock Out requires QR code scan)
- UC-07 includes UC-09   (Stock Move requires QR code scan)
- UC-05 includes UC-10   (Stock In requires capacity validation)
- UC-07 includes UC-10   (Stock Move requires capacity validation)
- UC-06 includes UC-12   (Stock Out requires expiry date check)
- UC-05 includes UC-14   (Stock In ends with data update)
- UC-06 includes UC-14   (Stock Out ends with data update)
- UC-07 includes UC-14   (Stock Move ends with data update)

«extend»:
- UC-11 extends UC-10    (error shown ONLY when validation fails)
- UC-13 extends UC-12    (warning assigned ONLY when expiry is invalid)

---

LAYOUT GUIDANCE:
- Place User on the left side.
- Place Admin on the right side, connected only to UC-03.
- Place System on the right side or bottom, connected to validation and update use cases.
- Draw the system boundary rectangle around all use cases.
- Use oval shapes for use cases, stick figures for actors.
- Use dashed arrows with «include» and «extend» labels for relationships.
- Group related use cases visually:
  - Top area: Login, Register, Approve Request
  - Middle area: Select Transaction Type
  - Bottom-left cluster: Stock In, Stock Move, Locators, Scan QR, Validate Capacity, Error Display
  - Bottom-right cluster: Stock Out, Scan QR, Validate Expiry, Warning Status
  - Bottom center: Update Inventory Data
```

---

## PlantUML Version

Copy-paste this into [https://www.plantuml.com/plantuml/uml](https://www.plantuml.com/plantuml/uml) or any PlantUML renderer:

```plantuml
@startuml
left to right direction
skinparam packageStyle rectangle
skinparam actorStyle awesome

actor User
actor Admin
actor System

rectangle "Warehouse Management System" {
  usecase "UC-01\nLogin" as UC01
  usecase "UC-02\nRegister / Sign In" as UC02
  usecase "UC-03\nApprove User Request" as UC03
  usecase "UC-04\nSelect Transaction Type" as UC04
  usecase "UC-05\nPerform Stock In" as UC05
  usecase "UC-06\nPerform Stock Out" as UC06
  usecase "UC-07\nPerform Stock Move" as UC07
  usecase "UC-08\nDetermine Source &\nDestination Locators" as UC08
  usecase "UC-09\nScan Item QR Code" as UC09
  usecase "UC-10\nValidate Item &\nAvailable Capacity" as UC10
  usecase "UC-11\nDisplay Error &\nRecommend Alternative Locator" as UC11
  usecase "UC-12\nValidate Expiry Date" as UC12
  usecase "UC-13\nAssign Warning Status" as UC13
  usecase "UC-14\nUpdate Inventory Data" as UC14
}

' Actor associations
User --> UC01
User --> UC02
User --> UC04
User --> UC05
User --> UC06
User --> UC07
User --> UC08
User --> UC09
Admin --> UC03
System --> UC10
System --> UC11
System --> UC12
System --> UC13
System --> UC14

' Include relationships
UC02 .> UC03 : <<include>>
UC04 .> UC05 : <<include>>
UC04 .> UC06 : <<include>>
UC04 .> UC07 : <<include>>
UC05 .> UC08 : <<include>>
UC07 .> UC08 : <<include>>
UC05 .> UC09 : <<include>>
UC06 .> UC09 : <<include>>
UC07 .> UC09 : <<include>>
UC05 .> UC10 : <<include>>
UC07 .> UC10 : <<include>>
UC06 .> UC12 : <<include>>
UC05 .> UC14 : <<include>>
UC06 .> UC14 : <<include>>
UC07 .> UC14 : <<include>>

' Extend relationships
UC11 .> UC10 : <<extend>>
UC13 .> UC12 : <<extend>>

@enduml
```

