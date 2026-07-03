// Source DB — raw, unclean customer data loaded with real-world data quality issues
export const SOURCE_CUSTOMERS = [
  { id: 1,  name: 'JOHN DOE',         email: 'john@acme.com',      phone: '555-1234-5678',    country: 'US',            join_date: '01/15/2024', status: 'Active',   age: 34  },
  { id: 2,  name: 'jane smith',       email: 'jane@acme.com',      phone: '(555) 234-5678',   country: 'USA',           join_date: '2024-02-20', status: 'active',   age: 28  },
  { id: 3,  name: 'Bob Johnson',      email: 'bob@acme.com',       phone: '5553456789',       country: 'United States', join_date: 'Mar 10 2024',status: 'ACTIVE',   age: -5  },
  { id: 4,  name: '  Alice Brown ',   email: 'alice@acme.com',     phone: '555.456.7890',     country: 'us',            join_date: '2024/04/05', status: 'inactive', age: 45  },
  { id: 5,  name: 'Charlie Davis',    email: null,                 phone: '555-567-8901',     country: 'UK',            join_date: '2024-05-12', status: 'Active',   age: 52  },
  { id: 6,  name: 'EVA WILSON',       email: 'eva@acme.com',       phone: '555-678-9012',     country: 'GB',            join_date: '06/18/2024', status: 'Inactive', age: 31  },
  { id: 7,  name: 'frank miller',     email: 'frank@acme.com',     phone: '+1-555-789-0123',  country: 'CA',            join_date: '2024-07-22', status: 'Active',   age: 29  },
  { id: 8,  name: 'GEORGE BROWN',     email: 'george@acme.com',    phone: '555 890 1234',     country: 'Canada',        join_date: 'Aug 30 2024',status: null,       age: 67  },
  { id: 9,  name: 'John Doe',         email: 'john@acme.com',      phone: '5559012345',       country: 'US',            join_date: '2024-09-14', status: 'Active',   age: 34  },
  { id: 10, name: '   ',              email: 'not-an-email',       phone: 'abc',              country: 'XYZ',           join_date: 'not-a-date', status: 'Unknown',  age: 999 },
  { id: 11, name: 'Maria Garcia',     email: 'maria@acme.com',     phone: '(555)111-2222',    country: 'MX',            join_date: '2024-10-01', status: 'active',   age: 38  },
  { id: 12, name: 'DAVID LEE',        email: 'david@acme.com',     phone: '555.222.3333',     country: 'us',            join_date: '10/15/2024', status: 'ACTIVE',   age: 41  },
  { id: 13, name: 'Sarah Connor',     email: 'sarah@acme.com',     phone: '555-333-4444',     country: 'US',            join_date: '2024-11-05', status: 'Active',   age: 35  },
  { id: 14, name: 'THOMAS MARTIN',    email: 'thomas@acme.com',    phone: '(555)444-5555',    country: 'us',            join_date: '11/20/2024', status: 'active',   age: 44  },
  { id: 15, name: 'linda white',      email: 'linda@acme.com',     phone: '5554567890',       country: 'USA',           join_date: '2024-12-01', status: 'ACTIVE',   age: 27  },
  { id: 16, name: 'PETER JACKSON',    email: 'peter@acme.com',     phone: '555.678.9012',     country: 'CA',            join_date: '2025-01-08', status: 'Active',   age: 52  },
  { id: 17, name: 'Rachel Adams',     email: null,                 phone: '555-789-0123',     country: 'GB',            join_date: '2025-01-15', status: 'Inactive', age: 39  },
  { id: 18, name: 'mike thompson',    email: 'mike@acme.com',      phone: '+1-555-890-1234',  country: 'US',            join_date: 'Feb 3 2025', status: 'active',   age: 31  },
  { id: 19, name: '  Nancy Drew  ',   email: 'nancy@acme.com',     phone: '555 901 2345',     country: 'US',            join_date: '2025-02-12', status: 'Active',   age: 42  },
  { id: 20, name: 'OLIVER TWIST',     email: 'oliver@acme.com',    phone: '(555)012-3456',    country: 'UK',            join_date: '02/20/2025', status: 'ACTIVE',   age: 19  },
  { id: 21, name: 'Patricia Wang',    email: 'patricia@acme.com',  phone: '555-123-4567',     country: 'US',            join_date: '2025-03-01', status: 'Active',   age: 56  },
  { id: 22, name: 'quincy jones',     email: 'quincy@acme.com',    phone: '5551234568',       country: 'United States', join_date: '2025-03-10', status: 'inactive', age: 33  },
  { id: 23, name: 'ROSE HILL',        email: 'rose@acme.com',      phone: '555.234.5679',     country: 'us',            join_date: 'Mar 20 2025',status: 'Active',   age: 47  },
  { id: 24, name: 'Samuel Adams',     email: 'sam@acme.com',       phone: '555-345-6780',     country: 'US',            join_date: '2025-04-02', status: 'Active',   age: 61  },
  { id: 25, name: 'Tina Turner',      email: 'tina@acme.com',      phone: null,               country: 'US',            join_date: '2025-04-10', status: 'Active',   age: 29  },
  { id: 26, name: 'ULRICH BECK',      email: 'ulrich@acme.com',    phone: '+49-555-456789',   country: 'DE',            join_date: '04/18/2025', status: 'active',   age: 38  },
  { id: 27, name: 'victoria lake',    email: 'victoria@acme.com',  phone: '555-567-8902',     country: 'AU',            join_date: '2025-05-01', status: 'ACTIVE',   age: 25  },
  { id: 28, name: 'Walter White',     email: 'walter@acme.com',    phone: '(555)678-9013',    country: 'US',            join_date: '2025-05-08', status: 'Active',   age: 55  },
  { id: 29, name: 'XENA WARRIOR',     email: 'not-valid-email',    phone: '555.789.0124',     country: 'GR',            join_date: '05/15/2025', status: 'Active',   age: 32  },
  { id: 30, name: 'yuki tanaka',      email: 'yuki@acme.com',      phone: '5557890125',       country: 'JP',            join_date: '2025-05-20', status: 'active',   age: 27  },
  { id: 31, name: 'Zara Brown',       email: 'zara@acme.com',      phone: '555 890 1235',     country: 'US',            join_date: 'May 25 2025',status: 'Active',   age: 34  },
  { id: 32, name: 'Aaron Mitchell',   email: 'aaron@acme.com',     phone: '555-901-2346',     country: 'CA',            join_date: '2025-06-01', status: 'Active',   age: 41  },
  { id: 33, name: 'BETTY FORD',       email: 'betty@acme.com',     phone: '(555)012-3457',    country: 'US',            join_date: '06/05/2025', status: 'ACTIVE',   age: 67  },
  { id: 34, name: 'carlos mendez',    email: 'carlos@acme.com',    phone: '5550123458',       country: 'MX',            join_date: '2025-06-10', status: 'active',   age: 38  },
  { id: 35, name: 'Diana Prince',     email: 'diana@acme.com',     phone: '555.123.4568',     country: 'US',            join_date: '2025-06-15', status: 'Active',   age: 45  },
  { id: 36, name: 'edgar ALLEN',      email: null,                 phone: '555-234-5680',     country: 'US',            join_date: '06/20/2025', status: 'Inactive', age: 52  },
  { id: 37, name: 'FIONA GREEN',      email: 'fiona@acme.com',     phone: '+1-555-345-6791',  country: 'US',            join_date: 'Jun 25 2025',status: 'active',   age: 29  },
  { id: 38, name: 'george BUSH',      email: 'george2@acme.com',   phone: '555 456 7891',     country: 'USA',           join_date: '2025-07-01', status: 'ACTIVE',   age: 77  },
  { id: 39, name: '  ',               email: 'blank@acme.com',     phone: 'xyz-abc',          country: 'XX',            join_date: 'not-valid',  status: 'Unknown',  age: -1  },
  { id: 40, name: 'Hannah Montana',   email: 'hannah@acme.com',    phone: '555-567-8903',     country: 'US',            join_date: '2025-07-10', status: 'Active',   age: 16  },
  { id: 41, name: 'IVAN DRAGO',       email: 'ivan@acme.com',      phone: '(555)678-9014',    country: 'RU',            join_date: '07/15/2025', status: 'active',   age: 45  },
  { id: 42, name: 'julia roberts',    email: 'julia@acme.com',     phone: '5556789015',       country: 'US',            join_date: '2025-07-20', status: 'ACTIVE',   age: 57  },
  { id: 43, name: 'Kevin Hart',       email: 'kevin@acme.com',     phone: '555.789.0126',     country: 'US',            join_date: 'Jul 25 2025',status: 'Active',   age: 44  },
  { id: 44, name: 'LAURA PALMER',     email: 'laura@acme.com',     phone: '555-890-1236',     country: 'us',            join_date: '2025-08-01', status: 'Active',   age: 25  },
  { id: 45, name: 'morgan freeman',   email: 'morgan@acme.com',    phone: '+1-555-901-2347',  country: 'US',            join_date: '08/05/2025', status: 'inactive', age: 87  },
  { id: 46, name: 'Nina Simone',      email: 'nina@acme.com',      phone: '555 012 3459',     country: 'US',            join_date: '2025-08-10', status: 'Active',   age: 145 },
  { id: 47, name: 'OSCAR WILDE',      email: 'oscar@acme.com',     phone: '(555)123-4569',    country: 'IE',            join_date: '08/15/2025', status: 'ACTIVE',   age: null },
  { id: 48, name: 'penelope cruz',    email: 'penelope@acme.com',  phone: '555.234.5681',     country: 'ES',            join_date: '2025-08-20', status: 'active',   age: 50  },
  { id: 49, name: 'Quinton Jackson',  email: 'qjackson@acme.com',  phone: '5552345682',       country: 'US',            join_date: 'Aug 25 2025',status: 'Active',   age: 45  },
  { id: 50, name: 'Rebecca Ferguson', email: 'rebecca@acme.com',   phone: '555-345-6792',     country: 'GB',            join_date: '2025-09-01', status: 'Active',   age: 37  },
]

// Source DB — orders table with referential and format issues
export const SOURCE_ORDERS = [
  { order_id: 'ORD-001', customer_id: 1,   product: 'Laptop',      qty: 2,   price: '1299.99', order_date: '2024-01-20', region: 'North America' },
  { order_id: 'ORD-002', customer_id: 2,   product: 'Mouse',       qty: -1,  price: '25.00',   order_date: '2024-02-25', region: 'north america' },
  { order_id: 'ORD-003', customer_id: 3,   product: null,          qty: 5,   price: '$499.00', order_date: '2024-03-15', region: 'NORTH AMERICA' },
  { order_id: 'ORD-004', customer_id: 4,   product: 'Keyboard',    qty: 1,   price: '79.99',   order_date: '04/01/2024', region: 'Europe'        },
  { order_id: 'ORD-005', customer_id: 99,  product: 'Monitor',     qty: 3,   price: '349.99',  order_date: '2024-05-18', region: 'Europe'        },
  { order_id: 'ORD-001', customer_id: 1,   product: 'Laptop',      qty: 2,   price: '1299.99', order_date: '2024-01-20', region: 'North America' },
  { order_id: 'ORD-006', customer_id: 6,   product: 'Headphones',  qty: 0,   price: '149.99',  order_date: 'Jun 5 2024', region: 'Asia Pacific'  },
  { order_id: 'ORD-007', customer_id: 7,   product: 'Webcam',      qty: 2,   price: '89',      order_date: '2024-07-30', region: 'north america' },
  { order_id: 'ORD-008', customer_id: 8,   product: 'Monitor',     qty: 1,   price: '349.99',  order_date: '2024-08-05', region: 'North America' },
  { order_id: 'ORD-009', customer_id: 9,   product: 'MOUSE',       qty: 2,   price: '$25.00',  order_date: 'Aug 10 2024',region: 'north america' },
  { order_id: 'ORD-010', customer_id: 10,  product: null,          qty: -3,  price: '79.99',   order_date: '2024-08-20', region: 'Europe'        },
  { order_id: 'ORD-011', customer_id: 11,  product: 'Laptop',      qty: 1,   price: '1299.99', order_date: '2024-09-01', region: 'North America' },
  { order_id: 'ORD-012', customer_id: 12,  product: 'Keyboard',    qty: 3,   price: '79.99',   order_date: '09/12/2024', region: 'north america' },
  { order_id: 'ORD-013', customer_id: 13,  product: 'Headphones',  qty: 1,   price: '$149.99', order_date: '2024-09-18', region: 'EUROPE'        },
  { order_id: 'ORD-014', customer_id: 14,  product: 'Webcam',      qty: 0,   price: '89.00',   order_date: 'Sep 25 2024',region: 'Asia Pacific'  },
  { order_id: 'ORD-015', customer_id: 999, product: 'Tablet',      qty: 2,   price: '499.99',  order_date: '2024-10-03', region: 'Asia pacific'  },
  { order_id: 'ORD-016', customer_id: 16,  product: 'Laptop',      qty: 1,   price: '1299.99', order_date: '10/10/2024', region: 'North America' },
  { order_id: 'ORD-017', customer_id: 17,  product: 'Mouse',       qty: 4,   price: '25.00',   order_date: '2024-10-15', region: 'Europe'        },
  { order_id: 'ORD-018', customer_id: 18,  product: 'Keyboard',    qty: -2,  price: '79.99',   order_date: 'Oct 20 2024',region: 'NORTH AMERICA' },
  { order_id: 'ORD-019', customer_id: 19,  product: 'Monitor',     qty: 1,   price: '$349.99', order_date: '2024-10-28', region: 'Europe'        },
  { order_id: 'ORD-020', customer_id: 20,  product: 'Headphones',  qty: 2,   price: '149.99',  order_date: '11/05/2024', region: 'Asia Pacific'  },
  { order_id: 'ORD-021', customer_id: 21,  product: 'Webcam',      qty: 1,   price: '89.00',   order_date: '2024-11-10', region: 'North America' },
  { order_id: 'ORD-022', customer_id: 22,  product: null,          qty: 3,   price: '199.99',  order_date: 'Nov 15 2024',region: 'north america' },
  { order_id: 'ORD-023', customer_id: 23,  product: 'Laptop',      qty: 1,   price: '1299.99', order_date: '2024-11-22', region: 'Europe'        },
  { order_id: 'ORD-024', customer_id: 24,  product: 'Tablet',      qty: 0,   price: '$499.99', order_date: '11/28/2024', region: 'Asia Pacific'  },
  { order_id: 'ORD-025', customer_id: 25,  product: 'Mouse',       qty: 5,   price: '25.00',   order_date: '2024-12-05', region: 'North America' },
  { order_id: 'ORD-026', customer_id: 26,  product: 'Keyboard',    qty: 2,   price: '79.99',   order_date: '2024-12-12', region: 'EUROPE'        },
  { order_id: 'ORD-027', customer_id: 27,  product: 'Monitor',     qty: 1,   price: '349.99',  order_date: 'Dec 18 2024',region: 'Asia pacific'  },
  { order_id: 'ORD-002', customer_id: 2,   product: 'Mouse',       qty: 1,   price: '25.00',   order_date: '2024-12-22', region: 'north america' },
  { order_id: 'ORD-028', customer_id: 28,  product: 'Headphones',  qty: 3,   price: '$149.99', order_date: '2024-12-28', region: 'North America' },
  { order_id: 'ORD-029', customer_id: 29,  product: 'Laptop',      qty: 1,   price: '1299.99', order_date: '01/05/2025', region: 'Europe'        },
  { order_id: 'ORD-030', customer_id: 30,  product: 'Webcam',      qty: -1,  price: '89.00',   order_date: '2025-01-10', region: 'Asia Pacific'  },
  { order_id: 'ORD-031', customer_id: 31,  product: 'Tablet',      qty: 2,   price: '499.99',  order_date: 'Jan 15 2025',region: 'North America' },
  { order_id: 'ORD-032', customer_id: 32,  product: 'Mouse',       qty: 1,   price: '25.00',   order_date: '2025-01-20', region: 'north america' },
  { order_id: 'ORD-033', customer_id: 33,  product: 'Keyboard',    qty: 4,   price: '$79.99',  order_date: '01/25/2025', region: 'EUROPE'        },
  { order_id: 'ORD-034', customer_id: 34,  product: null,          qty: 2,   price: '199.99',  order_date: '2025-02-01', region: 'North America' },
  { order_id: 'ORD-035', customer_id: 35,  product: 'Laptop',      qty: 1,   price: '1299.99', order_date: 'Feb 5 2025', region: 'Europe'        },
  { order_id: 'ORD-036', customer_id: 36,  product: 'Monitor',     qty: 0,   price: '349.99',  order_date: '2025-02-10', region: 'Asia Pacific'  },
  { order_id: 'ORD-037', customer_id: 37,  product: 'Headphones',  qty: 2,   price: '$149.99', order_date: '02/14/2025', region: 'North America' },
  { order_id: 'ORD-038', customer_id: 850, product: 'Tablet',      qty: 3,   price: '499.99',  order_date: '2025-02-18', region: 'Asia pacific'  },
  { order_id: 'ORD-039', customer_id: 39,  product: 'Webcam',      qty: 1,   price: '89.00',   order_date: 'Feb 22 2025',region: 'north america' },
  { order_id: 'ORD-040', customer_id: 40,  product: 'Mouse',       qty: -2,  price: '25.00',   order_date: '2025-02-28', region: 'North America' },
  { order_id: 'ORD-041', customer_id: 41,  product: 'Keyboard',    qty: 3,   price: '$79.99',  order_date: '03/05/2025', region: 'EUROPE'        },
  { order_id: 'ORD-042', customer_id: 42,  product: 'Monitor',     qty: 1,   price: '349.99',  order_date: '2025-03-10', region: 'Europe'        },
  { order_id: 'ORD-043', customer_id: 43,  product: null,          qty: 2,   price: '199.99',  order_date: 'Mar 15 2025',region: 'Asia Pacific'  },
  { order_id: 'ORD-044', customer_id: 44,  product: 'Laptop',      qty: 1,   price: '1299.99', order_date: '2025-03-20', region: 'North America' },
]

// Source DB — products table
export const SOURCE_PRODUCTS = [
  { product_id: 'P001', name: 'Laptop',         category: 'Electronics', price: '1299.99', stock: 45,  sku: 'LAP-001' },
  { product_id: 'P002', name: 'mouse',          category: 'electronics', price: '25.00',   stock: 200, sku: 'MOU-002' },
  { product_id: 'P003', name: 'KEYBOARD',       category: 'ELECTRONICS', price: '79.99',   stock: -10, sku: 'KEY-003' },
  { product_id: 'P004', name: 'Monitor',        category: 'Electronics', price: '$349.99', stock: 30,  sku: 'MON-004' },
  { product_id: 'P005', name: 'Headphones',     category: 'Electronics', price: '149.99',  stock: 75,  sku: null      },
  { product_id: 'P006', name: 'Webcam',         category: null,          price: '89.00',   stock: 60,  sku: 'WEB-006' },
  { product_id: 'P003', name: 'Keyboard',       category: 'Electronics', price: '79.99',   stock: 110, sku: 'KEY-003' },
  { product_id: 'P007', name: 'TABLET',         category: 'electronics', price: '499.99',  stock: 22,  sku: 'TAB-007' },
  { product_id: 'P008', name: 'usb hub',        category: 'Accessories', price: '$29.99',  stock: 150, sku: 'USB-008' },
  { product_id: 'P009', name: 'Mousepad',       category: 'accessories', price: '15.99',   stock: -5,  sku: null      },
  { product_id: 'P010', name: 'HDMI Cable',     category: 'ACCESSORIES', price: '12.99',   stock: 300, sku: 'HDM-010' },
  { product_id: 'P011', name: 'Desk Lamp',      category: 'Furniture',   price: '$45.00',  stock: 80,  sku: 'DSK-011' },
  { product_id: 'P012', name: 'laptop stand',   category: 'furniture',   price: '39.99',   stock: 55,  sku: 'LPS-012' },
  { product_id: 'P013', name: 'SPEAKER',        category: 'Electronics', price: '199.99',  stock: 40,  sku: null      },
  { product_id: 'P014', name: 'Microphone',     category: null,          price: '129.99',  stock: 25,  sku: 'MIC-014' },
  { product_id: 'P015', name: 'Power Bank',     category: 'Electronics', price: '$79.99',  stock: -3,  sku: 'PWR-015' },
  { product_id: 'P016', name: 'keyboard cover', category: 'accessories', price: '9.99',    stock: 500, sku: 'KBC-016' },
  { product_id: 'P017', name: 'MONITOR STAND',  category: 'FURNITURE',   price: '55.00',   stock: 18,  sku: 'MNS-017' },
  { product_id: 'P018', name: 'Wireless Mouse', category: 'Electronics', price: '$35.00',  stock: 120, sku: 'WMS-018' },
  { product_id: 'P019', name: 'smart watch',    category: 'electronics', price: '249.99',  stock: 30,  sku: null      },
  { product_id: 'P020', name: 'USB-C Hub',      category: 'Accessories', price: '49.99',   stock: -8,  sku: 'UCH-020' },
  { product_id: 'P021', name: 'GAMING CHAIR',   category: 'FURNITURE',   price: '$299.99', stock: 12,  sku: 'GCH-021' },
  { product_id: 'P022', name: 'screen cleaner', category: 'accessories', price: '7.99',    stock: 400, sku: 'SCL-022' },
  { product_id: 'P023', name: 'Ethernet Cable', category: 'Accessories', price: '14.99',   stock: 250, sku: 'ETH-023' },
  { product_id: 'P024', name: 'PRINTER',        category: 'electronics', price: '189.99',  stock: 15,  sku: null      },
  { product_id: 'P025', name: 'Ink Cartridge',  category: 'Electronics', price: '$24.99',  stock: -2,  sku: 'INK-025' },
  { product_id: 'P026', name: 'cable organizer',category: 'accessories', price: '11.99',   stock: 175, sku: 'CBO-026' },
  { product_id: 'P007', name: 'Tablet',         category: 'Electronics', price: '499.99',  stock: 40,  sku: 'TAB-007' },
  { product_id: 'P027', name: 'Noise Canceling Headphones', category: 'Electronics', price: '299.99', stock: 35, sku: 'NCH-027' },
  { product_id: 'P028', name: 'PHONE STAND',    category: 'ACCESSORIES', price: '$19.99',  stock: 90,  sku: null      },
  { product_id: 'P029', name: 'keyboard tray',  category: 'furniture',   price: '65.00',   stock: -4,  sku: 'KBT-029' },
  { product_id: 'P030', name: 'SSD Drive',      category: 'Electronics', price: '149.99',  stock: 60,  sku: 'SSD-030' },
  { product_id: 'P031', name: 'DOCKING STATION',category: 'electronics', price: '$179.99', stock: 20,  sku: 'DKS-031' },
  { product_id: 'P032', name: 'webcam cover',   category: null,          price: '5.99',    stock: 600, sku: 'WCC-032' },
  { product_id: 'P033', name: 'Portable Speaker',category: 'Electronics',price: '89.99',   stock: 45,  sku: null      },
  { product_id: 'P034', name: 'laptop bag',     category: 'accessories', price: '49.99',   stock: 80,  sku: 'LPB-034' },
  { product_id: 'P035', name: 'STANDING DESK',  category: 'FURNITURE',   price: '$549.99', stock: 8,   sku: 'STD-035' },
  { product_id: 'P036', name: 'Mechanical Keyboard', category: 'Electronics', price: '129.99', stock: -1, sku: 'MEK-036' },
  { product_id: 'P037', name: 'monitor riser',  category: 'furniture',   price: '35.00',   stock: 50,  sku: 'MNR-037' },
  { product_id: 'P038', name: 'GAMING MOUSE',   category: 'electronics', price: '$59.99',  stock: 70,  sku: null      },
  { product_id: 'P039', name: 'Screen Protector',category: 'Accessories',price: '13.99',   stock: 300, sku: 'SCP-039' },
  { product_id: 'P040', name: 'WIRELESS KEYBOARD', category: 'ELECTRONICS', price: '99.99', stock: 40, sku: 'WKB-040' },
  { product_id: 'P041', name: 'desk organizer', category: 'accessories', price: '$25.00',  stock: 120, sku: 'ORG-041' },
  { product_id: 'P042', name: 'LED Ring Light', category: 'Electronics', price: '45.99',   stock: 55,  sku: 'LRL-042' },
]

// ── Helpers for normalizing stored target data ────────────────────────────────
const _MONTHS = { jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12' }

function _normalizePhone(v) {
  if (v == null) return v
  const digits = String(v).replace(/[^0-9]/g, '')
  return digits.length >= 7 ? digits : v   // only replace if result looks like a number
}

function _normalizeISODate(v) {
  if (v == null) return v
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s                                        // already ISO
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s))                                               // MM/DD/YYYY
    return `${s.slice(6)}-${s.slice(0,2)}-${s.slice(3,5)}`
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(s)) return s.replace(/\//g, '-')                 // YYYY/MM/DD
  const m = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s*(\d{4})$/)                      // Mon D YYYY
  if (m) return `${m[3]}-${_MONTHS[m[1].toLowerCase()] || '01'}-${m[2].padStart(2,'0')}`
  return v
}

function _normalizeRegion(v) {
  if (v == null) return v
  const map = { 'NORTH AMERICA': 'North America', 'north america': 'North America',
                'EUROPE': 'Europe', 'europe': 'Europe',
                'ASIA PACIFIC': 'Asia Pacific', 'asia pacific': 'Asia Pacific' }
  return map[String(v).trim()] ?? v
}

function _removePrefix(v, prefix) {
  if (v == null) return v
  const s = String(v)
  return s.startsWith(prefix) ? s.slice(prefix.length) : s
}

// Target DB — starts empty, gets populated when user saves cleaned data.
// Auto-migrates data formats for all tables if saved before those pipeline steps existed.
export const getTargetDB = () => {
  try {
    const saved = localStorage.getItem('dqa_target_db')
    if (!saved) return { customers: [], orders: [], products: [] }
    const db = JSON.parse(saved)
    let dirty = false

    if (db.customers?.length > 0) {
      const fixed = db.customers.map(r => ({
        ...r,
        phone:     _normalizePhone(r.phone),
        join_date: _normalizeISODate(r.join_date),
        email:     (r.email != null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) ? null : r.email,
      }))
      if (JSON.stringify(fixed) !== JSON.stringify(db.customers)) { db.customers = fixed; dirty = true }
    }

    if (db.orders?.length > 0) {
      const fixed = db.orders.map(r => ({
        ...r,
        order_date: _normalizeISODate(r.order_date),
        price:      _removePrefix(r.price, '$'),
        region:     _normalizeRegion(r.region),
      }))
      if (JSON.stringify(fixed) !== JSON.stringify(db.orders)) { db.orders = fixed; dirty = true }
    }

    if (db.products?.length > 0) {
      const fixed = db.products.map(r => ({
        ...r,
        price: _removePrefix(r.price, '$'),
        stock: (r.stock != null && Number(r.stock) < 0) ? 0 : r.stock,
        category: r.category
          ? r.category.charAt(0).toUpperCase() + r.category.slice(1).toLowerCase()
          : r.category,
      }))
      if (JSON.stringify(fixed) !== JSON.stringify(db.products)) { db.products = fixed; dirty = true }
    }

    if (dirty) localStorage.setItem('dqa_target_db', JSON.stringify(db))
    return db
  } catch {
    return { customers: [], orders: [], products: [] }
  }
}

export const saveTargetTable = (tableName, rows) => {
  const db = getTargetDB()
  db[tableName] = rows
  localStorage.setItem('dqa_target_db', JSON.stringify(db))
  window.dispatchEvent(new Event('target-db-updated'))
}

// Target schemas — column definitions for tables created via DDL (persists even when empty)
export const getTargetSchemas = () => {
  try {
    const s = localStorage.getItem('dqa_target_schemas')
    return s ? JSON.parse(s) : {}
  } catch { return {} }
}

export const saveTargetSchema = (tableName, columns) => {
  const schemas = getTargetSchemas()
  schemas[tableName] = columns
  localStorage.setItem('dqa_target_schemas', JSON.stringify(schemas))
  window.dispatchEvent(new Event('target-db-updated'))
}

export const deleteTargetTable = (tableName) => {
  const db = getTargetDB()
  const schemas = getTargetSchemas()
  delete db[tableName]
  delete schemas[tableName]
  localStorage.setItem('dqa_target_db', JSON.stringify(db))
  localStorage.setItem('dqa_target_schemas', JSON.stringify(schemas))
  window.dispatchEvent(new Event('target-db-updated'))
}

export const clearTargetDB = () => {
  localStorage.removeItem('dqa_target_db')
  localStorage.removeItem('dqa_target_schemas')
  window.dispatchEvent(new Event('target-db-updated'))
}


// Schema metadata for both DBs
export const SOURCE_SCHEMA = {
  name: 'SourceDB',
  tables: [
    {
      name: 'customers',
      rowCount: SOURCE_CUSTOMERS.length,
      columns: [
        { name: 'id',        type: 'INT',      nullable: false, pk: true  },
        { name: 'name',      type: 'VARCHAR',  nullable: true,  pk: false },
        { name: 'email',     type: 'VARCHAR',  nullable: true,  pk: false },
        { name: 'phone',     type: 'VARCHAR',  nullable: true,  pk: false },
        { name: 'country',   type: 'VARCHAR',  nullable: true,  pk: false },
        { name: 'join_date', type: 'VARCHAR',  nullable: true,  pk: false },
        { name: 'status',    type: 'VARCHAR',  nullable: true,  pk: false },
        { name: 'age',       type: 'INT',      nullable: true,  pk: false },
      ],
    },
    {
      name: 'orders',
      rowCount: SOURCE_ORDERS.length,
      columns: [
        { name: 'order_id',    type: 'VARCHAR', nullable: false, pk: true  },
        { name: 'customer_id', type: 'INT',     nullable: false, pk: false },
        { name: 'product',     type: 'VARCHAR', nullable: true,  pk: false },
        { name: 'qty',         type: 'INT',     nullable: false, pk: false },
        { name: 'price',       type: 'VARCHAR', nullable: false, pk: false },
        { name: 'order_date',  type: 'VARCHAR', nullable: false, pk: false },
        { name: 'region',      type: 'VARCHAR', nullable: true,  pk: false },
      ],
    },
    {
      name: 'products',
      rowCount: SOURCE_PRODUCTS.length,
      columns: [
        { name: 'product_id', type: 'VARCHAR', nullable: false, pk: true  },
        { name: 'name',       type: 'VARCHAR', nullable: false, pk: false },
        { name: 'category',   type: 'VARCHAR', nullable: true,  pk: false },
        { name: 'price',      type: 'VARCHAR', nullable: false, pk: false },
        { name: 'stock',      type: 'INT',     nullable: false, pk: false },
        { name: 'sku',        type: 'VARCHAR', nullable: true,  pk: false },
      ],
    },
  ],
}

// Data quality issues detected for each table (for the dashboard cards)
export const DATA_QUALITY_ISSUES = {
  customers: [
    { type: 'null',      severity: 'error',   count: 4,  description: 'NULL values in email, status, age, phone' },
    { type: 'format',    severity: 'warning',  count: 12, description: 'Inconsistent phone formats across 12 rows' },
    { type: 'case',      severity: 'warning',  count: 18, description: 'Mixed case in name, status, country' },
    { type: 'duplicate', severity: 'error',   count: 2,  description: 'Duplicate email: john@acme.com' },
    { type: 'invalid',   severity: 'error',   count: 4,  description: 'Invalid age values (negative, >120)' },
    { type: 'whitespace',severity: 'warning',  count: 3,  description: 'Leading/trailing spaces in name' },
    { type: 'date',      severity: 'warning',  count: 10, description: 'Inconsistent date formats' },
    { type: 'reference', severity: 'error',   count: 2,  description: 'Invalid country codes: XYZ, XX' },
  ],
  orders: [
    { type: 'duplicate', severity: 'error',   count: 2,  description: 'Duplicate order_ids: ORD-001, ORD-002' },
    { type: 'null',      severity: 'error',   count: 4,  description: 'NULL product names in multiple orders' },
    { type: 'invalid',   severity: 'error',   count: 6,  description: 'Invalid qty: negative or zero values' },
    { type: 'format',    severity: 'warning',  count: 8,  description: 'Price stored as string with $ prefix' },
    { type: 'reference', severity: 'error',   count: 3,  description: 'customer_id 99, 999, 850 not in customers' },
    { type: 'case',      severity: 'warning',  count: 8,  description: 'Inconsistent region casing' },
    { type: 'date',      severity: 'warning',  count: 6,  description: 'Inconsistent date formats' },
  ],
  products: [
    { type: 'duplicate', severity: 'error',   count: 2,  description: 'Duplicate product_ids: P003, P007' },
    { type: 'null',      severity: 'error',   count: 5,  description: 'NULL values in category, sku' },
    { type: 'invalid',   severity: 'error',   count: 7,  description: 'Negative stock values' },
    { type: 'format',    severity: 'warning',  count: 9,  description: 'Price stored with $ prefix' },
    { type: 'case',      severity: 'warning',  count: 14, description: 'Inconsistent casing in name, category' },
  ],
}

// Cell highlights for source table preview (key = "rowIndex-columnName")
export const CUSTOMER_HIGHLIGHTS = {
  '0-name':    'error',    // JOHN DOE (all caps)
  '1-name':    'warning',  // jane smith (all lower)
  '2-name':    'warning',  // Bob Johnson
  '3-name':    'warning',  // "  Alice Brown " (extra spaces)
  '4-email':   'error',    // null
  '7-status':  'error',    // null
  '8-email':   'error',    // duplicate john@acme.com
  '9-name':    'error',    // blank
  '9-email':   'error',    // invalid email
  '9-phone':   'error',    // invalid
  '9-country': 'error',    // invalid country code XYZ
  '9-age':     'error',    // 999
  '2-age':     'error',    // -5
  '0-email':   'warning',  // will be dup when we see id 9
  '13-name':   'warning',  // THOMAS MARTIN (all caps)
  '14-name':   'warning',  // linda white (all lower)
  '16-email':  'error',    // null
  '18-name':   'warning',  // "  Nancy Drew  " (spaces)
  '28-email':  'error',    // not-valid-email
  '35-email':  'error',    // null
  '38-name':   'error',    // blank "  "
  '38-phone':  'error',    // xyz-abc invalid
  '38-country':'error',    // XX invalid code
  '38-age':    'error',    // -1
  '45-age':    'error',    // 145 unrealistic
  '46-age':    'error',    // null
}

export const ORDER_HIGHLIGHTS = {
  '1-qty':        'error',    // -1 quantity
  '2-product':    'error',    // NULL product
  '2-price':      'warning',  // $ prefix
  '2-region':     'warning',  // all caps
  '3-order_date': 'warning',  // non-standard date
  '4-customer_id':'error',    // FK 99 does not exist
  '5-order_id':   'error',    // duplicate ORD-001
  '6-qty':        'error',    // 0 qty
  '6-order_date': 'warning',  // non-standard date
  '1-region':     'warning',  // lowercase
  '7-region':     'warning',  // lowercase
  '8-product':    'warning',  // null
  '9-price':      'warning',  // $ prefix
  '9-region':     'warning',  // lowercase
  '10-qty':       'error',    // -3
  '10-product':   'error',    // null
  '12-price':     'warning',  // $ prefix
  '12-region':    'warning',  // all caps
  '13-qty':       'error',    // 0
  '14-customer_id':'error',   // 999 does not exist
  '14-region':    'warning',  // wrong case
  '17-qty':       'error',    // -2
  '17-region':    'warning',  // all caps
  '18-price':     'warning',  // $ prefix
  '21-product':   'error',    // null
  '21-region':    'warning',  // lowercase
  '23-qty':       'error',    // 0
  '23-price':     'warning',  // $ prefix
  '27-order_id':  'error',    // duplicate ORD-002
  '29-qty':       'error',    // -1
  '35-qty':       'error',    // 0
  '37-customer_id':'error',   // 850 does not exist
  '39-qty':       'error',    // -2
  '40-price':     'warning',  // $ prefix
  '40-region':    'warning',  // all caps
  '43-product':   'error',    // null
}

export const PRODUCT_HIGHLIGHTS = {
  '1-name':       'warning',  // mouse (lowercase)
  '1-category':   'warning',  // electronics (lowercase)
  '2-name':       'warning',  // KEYBOARD (allcaps)
  '2-category':   'warning',  // ELECTRONICS (allcaps)
  '2-stock':      'error',    // -10 negative stock
  '3-price':      'warning',  // $ prefix
  '4-sku':        'error',    // NULL sku
  '5-category':   'error',    // NULL category
  '6-product_id': 'error',    // duplicate P003
  '7-name':       'warning',  // TABLET (allcaps)
  '7-category':   'warning',  // electronics (lowercase)
  '8-price':      'warning',  // $ prefix
  '9-stock':      'error',    // -5 negative
  '9-sku':        'error',    // NULL
  '10-category':  'warning',  // all caps
  '11-price':     'warning',  // $ prefix
  '12-category':  'warning',  // lowercase
  '13-sku':       'error',    // NULL
  '13-name':      'warning',  // SPEAKER allcaps
  '14-category':  'error',    // NULL
  '15-price':     'warning',  // $ prefix
  '15-stock':     'error',    // -3 negative
  '16-category':  'warning',  // lowercase
  '17-category':  'warning',  // all caps
  '17-name':      'warning',  // all caps
  '18-price':     'warning',  // $ prefix
  '19-sku':       'error',    // NULL
  '20-stock':     'error',    // -8 negative
  '21-name':      'warning',  // allcaps
  '21-category':  'warning',  // allcaps
  '21-price':     'warning',  // $ prefix
  '23-sku':       'error',    // NULL
  '24-name':      'warning',  // allcaps
  '25-price':     'warning',  // $ prefix
  '25-stock':     'error',    // -2 negative
  '27-product_id':'error',    // duplicate P007
  '29-sku':       'error',    // NULL
  '29-name':      'warning',  // allcaps
  '30-stock':     'error',    // -4 negative
  '31-price':     'warning',  // $ prefix
  '31-name':      'warning',  // allcaps
  '32-category':  'error',    // NULL
  '33-sku':       'error',    // NULL
  '35-stock':     'error',    // -1 negative
  '37-name':      'warning',  // allcaps
  '38-price':     'warning',  // $ prefix
  '38-sku':       'error',    // NULL
  '40-name':      'warning',  // allcaps
  '40-category':  'warning',  // allcaps
  '41-price':     'warning',  // $ prefix
}

// Pre-built transformation recipes shown as suggestions
export const TRANSFORM_RECIPES = [
  {
    id: 'clean-names',
    title: 'Standardize Customer Names',
    description: 'Trim whitespace and apply proper title case to all names',
    table: 'customers',
    sql: `-- Step 1: Remove leading/trailing whitespace
-- Step 2: Apply title case (PROPER/INITCAP)
SELECT
  id,
  TRIM(
    REPLACE(REPLACE(REPLACE(name, '  ', ' '), '  ', ' '), '  ', ' ')
  ) AS name_trimmed,
  UPPER(SUBSTRING(LOWER(TRIM(name)), 1, 1)) ||
  LOWER(SUBSTRING(TRIM(name), 2)) AS name_proper
FROM customers
WHERE name IS NOT NULL AND TRIM(name) != '';`,
    columns: ['name'],
  },
  {
    id: 'standardize-phones',
    title: 'Normalize Phone Numbers',
    description: 'Strip all non-numeric characters, validate 10-digit US format',
    table: 'customers',
    sql: `-- Remove all non-numeric characters from phone
-- Validate that result is exactly 10 digits
SELECT
  id,
  phone AS phone_original,
  REGEXP_REPLACE(phone, '[^0-9]', '') AS phone_digits,
  CASE
    WHEN LENGTH(REGEXP_REPLACE(phone, '[^0-9]', '')) = 10 THEN 'VALID'
    WHEN LENGTH(REGEXP_REPLACE(phone, '[^0-9]', '')) = 11 THEN 'VALID_WITH_COUNTRY'
    ELSE 'INVALID'
  END AS phone_status
FROM customers;`,
    columns: ['phone'],
  },
  {
    id: 'standardize-country',
    title: 'Normalize Country Codes',
    description: 'Map all country name variants to ISO 2-letter codes',
    table: 'customers',
    sql: `-- Map country name variants to standard ISO codes
SELECT
  id,
  country AS country_original,
  CASE
    WHEN UPPER(TRIM(country)) IN ('US', 'USA', 'UNITED STATES', 'UNITED STATES OF AMERICA')
      THEN 'US'
    WHEN UPPER(TRIM(country)) IN ('UK', 'GB', 'GREAT BRITAIN', 'UNITED KINGDOM')
      THEN 'GB'
    WHEN UPPER(TRIM(country)) IN ('CA', 'CANADA')
      THEN 'CA'
    WHEN UPPER(TRIM(country)) IN ('MX', 'MEXICO')
      THEN 'MX'
    ELSE UPPER(TRIM(country))
  END AS country_normalized
FROM customers;`,
    columns: ['country'],
  },
  {
    id: 'remove-duplicates',
    title: 'Remove Duplicate Emails',
    description: 'Keep only the first occurrence (lowest ID) for duplicate emails',
    table: 'customers',
    sql: `-- Identify and remove duplicate emails
-- Keep row with lowest ID
SELECT *
FROM customers
WHERE id IN (
  SELECT MIN(id)
  FROM customers
  WHERE email IS NOT NULL
  GROUP BY LOWER(TRIM(email))
)
AND TRIM(name) != ''
AND name IS NOT NULL;`,
    columns: ['email', 'id'],
  },
  {
    id: 'validate-age',
    title: 'Validate Age Range',
    description: 'Flag or null out impossible age values (< 0 or > 120)',
    table: 'customers',
    sql: `-- Flag invalid ages and set to NULL
SELECT
  id,
  name,
  age AS age_original,
  CASE
    WHEN age < 0 THEN NULL
    WHEN age > 120 THEN NULL
    ELSE age
  END AS age_cleaned,
  CASE
    WHEN age < 0 THEN 'NEGATIVE'
    WHEN age > 120 THEN 'UNREALISTIC'
    ELSE 'VALID'
  END AS age_flag
FROM customers;`,
    columns: ['age'],
  },
]

// Generic reusable rules — apply to any table with matching column names
export const REUSABLE_RULES = [
  {
    id: 'rule-phone-std',
    name: 'Standardize Phone Numbers',
    description: 'Strip all non-digit characters from phone column. Works on any table with a phone column.',
    icon: '📞',
    columns: ['phone'],
    tables: null,
    sql: `-- Standardize phone: strip all non-digit characters\nUPDATE {table}\nSET phone = REGEXP_REPLACE(phone, '[^0-9]', '')\nWHERE phone IS NOT NULL;\n\n-- Flag invalid phone lengths\nSELECT id, phone,\n  CASE\n    WHEN LENGTH(REGEXP_REPLACE(phone, '[^0-9]', '')) = 10 THEN 'VALID_10D'\n    WHEN LENGTH(REGEXP_REPLACE(phone, '[^0-9]', '')) = 11 THEN 'VALID_11D'\n    ELSE 'INVALID'\n  END AS phone_status\nFROM {table};`,
  },
  {
    id: 'rule-name-titlecase',
    name: 'Title Case & Trim Name',
    description: 'Remove leading/trailing whitespace and apply Title Case to any name column.',
    icon: '✏️',
    columns: ['name'],
    tables: null,
    sql: `-- Trim and title-case name column\nUPDATE {table}\nSET name = TRIM(name)\nWHERE name IS NOT NULL;\n\nUPDATE {table}\nSET name = UPPER(SUBSTRING(name,1,1)) || LOWER(SUBSTRING(name,2))\nWHERE name IS NOT NULL AND TRIM(name) != '';`,
  },
  {
    id: 'rule-status-lower',
    name: 'Normalize Status to Lowercase',
    description: 'Lowercase all status/state column values for consistency.',
    icon: '🔡',
    columns: ['status', 'state'],
    tables: null,
    sql: `-- Normalize status column to lowercase\nUPDATE {table}\nSET status = LOWER(status)\nWHERE status IS NOT NULL;`,
  },
  {
    id: 'rule-price-clean',
    name: 'Clean Price Column',
    description: 'Remove $ prefix and currency symbols from price columns.',
    icon: '💲',
    columns: ['price', 'amount', 'cost'],
    tables: null,
    sql: `-- Remove $ and currency symbols from price\nUPDATE {table}\nSET price = REPLACE(price, '$', '')\nWHERE price LIKE '$%';`,
  },
  {
    id: 'rule-remove-blanks',
    name: 'Remove Blank/NULL Name Rows',
    description: 'Delete rows where the name column is NULL or contains only whitespace.',
    icon: '🗑️',
    columns: ['name'],
    tables: null,
    sql: `-- Remove rows with NULL or blank name\nDELETE FROM {table}\nWHERE name IS NULL OR TRIM(name) = '';`,
  },
  {
    id: 'rule-negative-stock',
    name: 'Fix Negative Stock Values',
    description: 'Set any negative stock/quantity values to 0.',
    icon: '📦',
    columns: ['stock', 'qty', 'quantity'],
    tables: null,
    sql: `-- Set negative stock values to 0\nUPDATE {table}\nSET stock = 0\nWHERE stock < 0;`,
  },
  {
    id: 'rule-remove-null-email',
    name: 'Remove Rows with NULL Email',
    description: 'Delete customer records where the email address is missing. Email is a required field — rows without it cannot be used for communications or deduplication.',
    icon: '✉️',
    columns: ['email'],
    tables: null,
    sql: `-- Completeness: email is a required field for all customer records\n-- Remove rows where email is NULL (cannot contact or deduplicate without email)\nDELETE FROM {table}\nWHERE email IS NULL;`,
  },
  {
    id: 'rule-country-codes',
    name: 'Normalize Country to ISO 2-Letter Code',
    description: 'Standardize country column to ISO 3166-1 alpha-2 codes (US, GB, CA…). Handles common variants like USA → US, United States → US, UK → GB, Canada → CA, then uppercases any remaining lowercase codes.',
    icon: '🌍',
    columns: ['country'],
    tables: null,
    sql: `-- Consistency: map common country name variants to ISO 2-letter codes\nUPDATE {table} SET country = 'US' WHERE country = 'USA';\nUPDATE {table} SET country = 'US' WHERE country = 'United States';\nUPDATE {table} SET country = 'GB' WHERE country = 'UK';\nUPDATE {table} SET country = 'CA' WHERE country = 'Canada';\nUPDATE {table} SET country = 'MX' WHERE country = 'Mexico';\n-- Uppercase any remaining lowercase codes (e.g. us → US)\nUPDATE {table} SET country = UPPER(TRIM(country)) WHERE country IS NOT NULL;`,
  },
]
