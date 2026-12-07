const request = require('supertest');
const app = require('../service');
const { Role, DB } = require('../database/database.js');

if (process.env.VSCODE_INSPECTOR_OPTIONS) {
  jest.setTimeout(60 * 1000 * 5); // 5 minutes while debugging
}

let testUser;
let testUserId;
let testUserAuthToken;

let adminUser;
let adminAuthToken;

let menuItemId;
let franchiseId;
let secondFranchiseId;
let storeId;

beforeAll(async () => {
  testUser = {
    name: `Diner ${randomName()}`,
    email: `${randomName()}@test.com`,
    password: 'a',
  };

  const registerRes = await request(app)
    .post('/api/auth')
    .send(testUser);

  expect(registerRes.status).toBe(200);

  testUserId = registerRes.body.user.id;
  testUserAuthToken = registerRes.body.token;
  expectValidJwt(testUserAuthToken);

  adminUser = await createAdminUser();

  const adminLoginRes = await request(app)
    .put('/api/auth')
    .send(adminUser);

  expect(adminLoginRes.status).toBe(200);

  adminAuthToken = adminLoginRes.body.token;
  expectValidJwt(adminAuthToken);
});

//service.js

test('GET / returns the welcome message', async () => {
  const response = await request(app).get('/');

  expect(response.status).toBe(200);
  expect(response.body.message).toBe('welcome to JWT Pizza');
  expect(response.body.version).toBeDefined();
});

test('GET /api/docs returns documentation without infrastructure details', async () => {
   const response = await request(app).get('/api/docs');
 
   expect(response.status).toBe(200);
   expect(Array.isArray(response.body.endpoints)).toBe(true);
   expect(response.body.version).toBeDefined();
   expect(response.body).not.toHaveProperty('config');
});

test('an unknown endpoint returns 404', async () => {
  const response = await request(app).get('/unknown-endpoint');

  expect(response.status).toBe(404);
  expect(response.body.message).toBe('unknown endpoint');
});

//authRouter.js

test('registration requires a name, email, and password', async () => {
  const response = await request(app)
    .post('/api/auth')
    .send({
      email: `${randomName()}@test.com`,
    });

  expect(response.status).toBe(400);
  expect(response.body.message).toBe(
    'name, email, and password are required'
  );
});

test('login returns the expected user and JWT', async () => {
  const response = await request(app)
    .put('/api/auth')
    .send(testUser);

  expect(response.status).toBe(200);
  expectValidJwt(response.body.token);

  const expectedUser = {
    name: testUser.name,
    email: testUser.email,
    roles: [{ role: Role.Diner }],
  };

  expect(response.body.user).toMatchObject(expectedUser);
});

test('login rejects an incorrect password', async () => {
   const response = await request(app)
     .put('/api/auth')
     .send({
       email: testUser.email,
       password: 'incorrect-password',
     });
 
   expect(response.status).toBe(401);
   expect(response.body.message).toBe('invalid credentials');
});

test('login rejects a missing password', async () => {
   const response = await request(app)
     .put('/api/auth')
     .send({
       email: testUser.email,
     });
 
   expect(response.status).toBe(400);
   expect(response.body.message).toBe(
     'email and password are required'
   );
 });
 
 test('login rejects an empty password', async () => {
   const response = await request(app)
     .put('/api/auth')
     .send({
       email: testUser.email,
       password: '',
     });
 
   expect(response.status).toBe(400);
   expect(response.body.message).toBe(
     'email and password are required'
   );
 });
 
 test('login returns the same error for an unknown account', async () => {
   const response = await request(app)
     .put('/api/auth')
     .send({
       email: `${randomName()}@missing.test`,
       password: 'incorrect-password',
     });
 
   expect(response.status).toBe(401);
   expect(response.body.message).toBe('invalid credentials');
});

test('a protected endpoint rejects an invalid token', async () => {
  await DB.loginUser(testUserId, 'bad.header.signature');

  const response = await request(app)
    .get('/api/user/me')
    .set('Authorization', 'Bearer bad.header.signature');

  expect(response.status).toBe(401);
});

test('logout requires authentication', async () => {
  const response = await request(app).delete('/api/auth');

  expect(response.status).toBe(401);
});

//userRouter.js

test('GET /api/user/me requires authentication', async () => {
  const response = await request(app).get('/api/user/me');

  expect(response.status).toBe(401);
});

test('GET /api/user/me returns the authenticated user', async () => {
  const response = await request(app)
    .get('/api/user/me')
    .set('Authorization', `Bearer ${testUserAuthToken}`);

  expect(response.status).toBe(200);
  expect(response.body.id).toBe(testUserId);
  expect(response.body.email).toBe(testUser.email);
});

test('a diner cannot update another user', async () => {
  const response = await request(app)
    .put(`/api/user/${adminUser.id}`)
    .set('Authorization', `Bearer ${testUserAuthToken}`)
    .send({
      name: 'Unauthorized change',
      email: adminUser.email,
      password: 'new-password',
    });

  expect(response.status).toBe(403);
  expect(response.body.message).toBe('unauthorized');
});

test('a diner can update their own account', async () => {
  const updatedUser = {
    name: `Updated ${randomName()}`,
    email: `${randomName()}@updated.com`,
    password: 'updated-password',
  };

  const response = await request(app)
    .put(`/api/user/${testUserId}`)
    .set('Authorization', `Bearer ${testUserAuthToken}`)
    .send(updatedUser);

  expect(response.status).toBe(200);
  expect(response.body.user.name).toBe(updatedUser.name);
  expect(response.body.user.email).toBe(updatedUser.email);
  expectValidJwt(response.body.token);

  testUser = updatedUser;
  testUserAuthToken = response.body.token;
});

test('a user can update only their name', async () => {
   const newName = `Name Only ${randomName()}`;
 
   const response = await request(app)
     .put(`/api/user/${testUserId}`)
     .set('Authorization', `Bearer ${testUserAuthToken}`)
     .send({ name: newName });
 
   expect(response.status).toBe(200);
   expect(response.body.user.id).toBe(testUserId);
   expect(response.body.user.name).toBe(newName);
   expect(response.body.user.email).toBe(testUser.email);
   expect(response.body.user).not.toHaveProperty('password');
   expectValidJwt(response.body.token);
 
   // Later tests use this account and token.
   testUser.name = newName;
   testUserAuthToken = response.body.token;
 });
 
 test('a user cannot update their name to an empty string', async () => {
   const response = await request(app)
     .put(`/api/user/${testUserId}`)
     .set('Authorization', `Bearer ${testUserAuthToken}`)
     .send({ name: '' });
 
   expect(response.status).toBe(400);
   expect(response.body.message).toBe(
     'name must be a non-empty string'
   );
 
   // Confirm the rejected request did not change the saved name.
   const profile = await request(app)
     .get('/api/user/me')
     .set('Authorization', `Bearer ${testUserAuthToken}`);
 
   expect(profile.status).toBe(200);
   expect(profile.body.name).toBe(testUser.name);
 });
 
 test('a user can save a name containing an apostrophe', async () => {
   const response = await request(app)
     .put(`/api/user/${testUserId}`)
     .set('Authorization', `Bearer ${testUserAuthToken}`)
     .send({ name: "O'Brien" });
 
   expect(response.status).toBe(200);
   expect(response.body.user.name).toBe("O'Brien");
   expectValidJwt(response.body.token);
 
   testUser.name = "O'Brien";
   testUserAuthToken = response.body.token;
 });
 
 test('a user cannot update their email to an invalid format', async () => {
   const response = await request(app)
     .put(`/api/user/${testUserId}`)
     .set('Authorization', `Bearer ${testUserAuthToken}`)
     .send({ email: 'not-an-email' });
 
   expect(response.status).toBe(400);
   expect(response.body.message).toBe('invalid email format');
 });
 
 test('a user cannot submit an empty update', async () => {
   const response = await request(app)
     .put(`/api/user/${testUserId}`)
     .set('Authorization', `Bearer ${testUserAuthToken}`)
     .send({});
 
   expect(response.status).toBe(400);
   expect(response.body.message).toBe(
     'at least one field is required'
   );
 });

test('list users unauthorized', async () => {
  const response = await request(app).get('/api/user');

  expect(response.status).toBe(401);
});

test('an admin can list users', async () => {
  const response = await request(app)
    .get('/api/user?page=1&limit=10&name=*')
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(response.status).toBe(200);
  expect(Array.isArray(response.body.users)).toBe(true);
  expect(response.body.users.length).toBeGreaterThan(0);
  expect(typeof response.body.more).toBe('boolean');

  for (const user of response.body.users) {
    expect(user).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        name: expect.any(String),
        email: expect.any(String),
        roles: expect.any(Array),
      })
    );

    expect(user).not.toHaveProperty('password');
  }
});

test('a diner cannot list users', async () => {
   const response = await request(app)
     .get('/api/user')
     .set('Authorization', `Bearer ${testUserAuthToken}`);
 
   expect(response.status).toBe(403);
 });

 test('an admin can filter users by name', async () => {
   const uniqueName = `Filter${randomName()}`;
 
   const registration = await request(app)
     .post('/api/auth')
     .send({
       name: uniqueName,
       email: `${randomName()}@test.com`,
       password: 'test-password',
     });
 
   expect(registration.status).toBe(200);
 
   const response = await request(app)
     .get('/api/user')
     .query({
       page: 1,
       limit: 10,
       name: `*${uniqueName}*`,
     })
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(response.status).toBe(200);
   expect(response.body.users).toHaveLength(1);
   expect(response.body.users[0]).toMatchObject({
     id: registration.body.user.id,
     name: uniqueName,
   });
   expect(response.body.more).toBe(false);
 });
 
 test('a name filter with no matches returns an empty list', async () => {
   const response = await request(app)
     .get('/api/user')
     .query({
       page: 1,
       limit: 10,
       name: `Missing${randomName()}`,
     })
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(response.status).toBe(200);
   expect(response.body).toEqual({
     users: [],
     more: false,
   });
 });
 
 test('an admin can paginate a filtered user list', async () => {
   const prefix = `Page${randomName()}`;
   const createdIds = [];
 
   // Create three matching users in a known order.
   for (let index = 1; index <= 3; index++) {
     const registration = await request(app)
       .post('/api/auth')
       .send({
         name: `${prefix} ${index}`,
         email: `${randomName()}@test.com`,
         password: 'test-password',
       });
 
     expect(registration.status).toBe(200);
     createdIds.push(registration.body.user.id);
   }
 
   const firstPage = await request(app)
     .get('/api/user')
     .query({
       page: 1,
       limit: 2,
       name: `*${prefix}*`,
     })
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(firstPage.status).toBe(200);
   expect(firstPage.body.users.map((user) => user.id))
     .toEqual(createdIds.slice(0, 2));
   expect(firstPage.body.more).toBe(true);
 
   const secondPage = await request(app)
     .get('/api/user')
     .query({
       page: 2,
       limit: 2,
       name: `*${prefix}*`,
     })
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(secondPage.status).toBe(200);
   expect(secondPage.body.users.map((user) => user.id))
     .toEqual(createdIds.slice(2));
   expect(secondPage.body.more).toBe(false);
 
   const thirdPage = await request(app)
     .get('/api/user')
     .query({
       page: 3,
       limit: 2,
       name: `*${prefix}*`,
     })
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(thirdPage.status).toBe(200);
   expect(thirdPage.body).toEqual({
     users: [],
     more: false,
   });
 });

 test('deleting a user requires authentication', async () => {
   const response = await request(app)
     .delete(`/api/user/${testUserId}`);
 
   expect(response.status).toBe(401);
 });
 
 test('a diner cannot delete a user', async () => {
   const response = await request(app)
     .delete(`/api/user/${testUserId}`)
     .set('Authorization', `Bearer ${testUserAuthToken}`);
 
   expect(response.status).toBe(403);
 });
 
 test('an admin can delete a user and revoke their access', async () => {
   const disposableUser = {
     name: `Delete${randomName()}`,
     email: `${randomName()}@test.com`,
     password: 'delete-test-password',
   };
 
   const registration = await request(app)
     .post('/api/auth')
     .send(disposableUser);
 
   expect(registration.status).toBe(200);
 
   const userId = registration.body.user.id;
   const userToken = registration.body.token;
 
   const deletion = await request(app)
     .delete(`/api/user/${userId}`)
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(deletion.status).toBe(200);
   expect(deletion.body.message).toBe('user deleted');
 
   // The deleted account should no longer appear in the list.
   const list = await request(app)
     .get('/api/user')
     .query({
       page: 1,
       limit: 10,
       name: disposableUser.name,
     })
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(list.status).toBe(200);
   expect(list.body.users).toEqual([]);
 
   // Its existing token should no longer provide access.
   const profile = await request(app)
     .get('/api/user/me')
     .set('Authorization', `Bearer ${userToken}`);
 
   expect(profile.status).toBe(401);
 
   // The account should no longer be able to log in.
   const login = await request(app)
     .put('/api/auth')
     .send({
       email: disposableUser.email,
       password: disposableUser.password,
     });
 
   expect(login.status).toBe(401);
 
   // Deleting the same account again should report that it is missing.
   const secondDeletion = await request(app)
     .delete(`/api/user/${userId}`)
     .set('Authorization', `Bearer ${adminAuthToken}`);
 
   expect(secondDeletion.status).toBe(404);
 });
 
test('updated credentials persist and allow login', async () => {
  const originalUser = {
    name: 'Update Test Diner',
    email: `${randomName()}@test.com`,
    password: 'original-password',
  };

  // Register a separate account.
  const registration = await request(app)
    .post('/api/auth')
    .send(originalUser);

  expect(registration.status).toBe(200);

  const userId = registration.body.user.id;
  const originalToken = registration.body.token;

  const changes = {
    name: 'Updated Test Diner',
    email: `${randomName()}@updated.com`,
    password: 'updated-password',
  };

  // Save changes through the real backend.
  const update = await request(app)
    .put(`/api/user/${userId}`)
    .set('Authorization', `Bearer ${originalToken}`)
    .send(changes);

  expect(update.status).toBe(200);
  expect(update.body.user).toMatchObject({
    id: userId,
    name: changes.name,
    email: changes.email,
  });
  expect(update.body.user).not.toHaveProperty('password');
  expectValidJwt(update.body.token);

  // Log out using the replacement token.
  const logout = await request(app)
    .delete('/api/auth')
    .set('Authorization', `Bearer ${update.body.token}`);

  expect(logout.status).toBe(200);

  // The updated email and password should work.
  const login = await request(app)
    .put('/api/auth')
    .send({
      email: changes.email,
      password: changes.password,
    });

  expect(login.status).toBe(200);
  expect(login.body.user).toMatchObject({
    id: userId,
    name: changes.name,
    email: changes.email,
  });
  expectValidJwt(login.body.token);

  // The old password should no longer work.
  const oldPasswordLogin = await request(app)
    .put('/api/auth')
    .send({
      email: changes.email,
      password: originalUser.password,
    });

  expect(oldPasswordLogin.status).toBe(401);

  // The old email should no longer work.
  const oldEmailLogin = await request(app)
    .put('/api/auth')
    .send({
      email: originalUser.email,
      password: originalUser.password,
    });

    expect(oldEmailLogin.status).toBe(401);
  });

test('updating a profile without a password keeps the existing password', async () => {
  const originalUser = {
    name: 'Keep Password Diner',
    email: `${randomName()}@test.com`,
    password: 'original-password',
  };

  const registration = await request(app)
    .post('/api/auth')
    .send(originalUser);

  expect(registration.status).toBe(200);

  const userId = registration.body.user.id;

  // The frontend omits password when the field is blank.
  const update = await request(app)
    .put(`/api/user/${userId}`)
    .set('Authorization', `Bearer ${registration.body.token}`)
    .send({
      name: 'Updated Name',
      email: originalUser.email,
    });

  expect(update.status).toBe(200);
  expect(update.body.user.name).toBe('Updated Name');
  expect(update.body.user).not.toHaveProperty('password');
  expectValidJwt(update.body.token);

  const logout = await request(app)
    .delete('/api/auth')
    .set('Authorization', `Bearer ${update.body.token}`);

  expect(logout.status).toBe(200);

  // The original password should still work.
  const login = await request(app)
    .put('/api/auth')
    .send({
      email: originalUser.email,
      password: originalUser.password,
    });

  expect(login.status).toBe(200);
  expect(login.body.user).toMatchObject({
    id: userId,
    name: 'Updated Name',
    email: originalUser.email,
  });
});

//orderRouter.js

test('GET /api/order/menu returns an array', async () => {
  const response = await request(app).get('/api/order/menu');

  expect(response.status).toBe(200);
  expect(Array.isArray(response.body)).toBe(true);
});

test('a diner cannot add a menu item', async () => {
  const response = await request(app)
    .put('/api/order/menu')
    .set('Authorization', `Bearer ${testUserAuthToken}`)
    .send({
      title: `Denied ${randomName()}`,
      description: 'This should not be added',
      image: 'denied.png',
      price: 0.01,
    });

  expect(response.status).toBe(403);
  expect(response.body.message).toBe('unable to add menu item');
});

test('an admin can add a menu item', async () => {
  const menuItem = {
    title: `Pizza ${randomName()}`,
    description: 'Coverage test pizza',
    image: 'coverage.png',
    price: 0.01,
  };

  const response = await request(app)
    .put('/api/order/menu')
    .set('Authorization', `Bearer ${adminAuthToken}`)
    .send(menuItem);

  expect(response.status).toBe(200);

  const savedItem = response.body.find(
    (item) => item.title === menuItem.title
  );

  expect(savedItem).toBeDefined();
  menuItemId = savedItem.id;
});

test('GET /api/order requires authentication', async () => {
  const response = await request(app).get('/api/order');

  expect(response.status).toBe(401);
});

test('an authenticated diner can get their orders', async () => {
  const response = await request(app)
    .get('/api/order')
    .set('Authorization', `Bearer ${testUserAuthToken}`);

  expect(response.status).toBe(200);
  expect(response.body.dinerId).toBe(testUserId);
  expect(Array.isArray(response.body.orders)).toBe(true);
});

test('chaos endpoint requires authentication', async () => {
  const response = await request(app).put('/api/order/chaos/true');

  expect(response.status).toBe(401);
});

test('a diner cannot enable chaos', async () => {
  const response = await request(app)
    .put('/api/order/chaos/true')
    .set('Authorization', `Bearer ${testUserAuthToken}`);

  expect(response.status).toBe(403);
});

test('an admin can enable and disable chaos', async () => {
  const enableResponse = await request(app)
    .put('/api/order/chaos/true')
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(enableResponse.status).toBe(200);
  expect(enableResponse.body.chaos).toBe(true);

  const disableResponse = await request(app)
    .put('/api/order/chaos/false')
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(disableResponse.status).toBe(200);
  expect(disableResponse.body.chaos).toBe(false);
});

test('chaos endpoint rejects an invalid state', async () => {
  const response = await request(app)
    .put('/api/order/chaos/invalid')
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(response.status).toBe(400);
});
//franchiseRouter.js

test('GET /api/franchise returns the public franchise list', async () => {
  const response = await request(app).get('/api/franchise');

  expect(response.status).toBe(200);
  expect(Array.isArray(response.body.franchises)).toBe(true);
  expect(typeof response.body.more).toBe('boolean');
});

test('a diner cannot create a franchise', async () => {
  const response = await request(app)
    .post('/api/franchise')
    .set('Authorization', `Bearer ${testUserAuthToken}`)
    .send({
      name: `Denied ${randomName()}`,
      admins: [{ email: adminUser.email }],
    });

  expect(response.status).toBe(403);
  expect(response.body.message).toBe('unable to create a franchise');
});

test('creating a franchise with an unknown admin fails', async () => {
  const response = await request(app)
    .post('/api/franchise')
    .set('Authorization', `Bearer ${adminAuthToken}`)
    .send({
      name: `Invalid ${randomName()}`,
      admins: [{ email: `${randomName()}@missing.com` }],
    });

  expect(response.status).toBe(404);
});

test('an admin can create a franchise', async () => {
  const response = await request(app)
    .post('/api/franchise')
    .set('Authorization', `Bearer ${adminAuthToken}`)
    .send({
      name: `Franchise ${randomName()}`,
      admins: [{ email: adminUser.email }],
    });

  expect(response.status).toBe(200);
  expect(response.body.id).toBeDefined();

  franchiseId = response.body.id;
});

test('an admin can create a second franchise', async () => {
  const response = await request(app)
    .post('/api/franchise')
    .set('Authorization', `Bearer ${adminAuthToken}`)
    .send({
      name: `Franchise ${randomName()}`,
      admins: [{ email: adminUser.email }],
    });

  expect(response.status).toBe(200);
  secondFranchiseId = response.body.id;
});

test('franchise pagination reports when more results exist', async () => {
  const response = await request(app)
    .get('/api/franchise?page=0&limit=1&name=*')
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(response.status).toBe(200);
  expect(response.body.franchises).toHaveLength(1);
  expect(response.body.more).toBe(true);
});

test('a diner can request their empty franchise list', async () => {
  const response = await request(app)
    .get(`/api/franchise/${testUserId}`)
    .set('Authorization', `Bearer ${testUserAuthToken}`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual([]);
});

test('an admin can request their franchises', async () => {
  const response = await request(app)
    .get(`/api/franchise/${adminUser.id}`)
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(response.status).toBe(200);
  expect(Array.isArray(response.body)).toBe(true);
  expect(response.body.length).toBeGreaterThan(0);
});

test('an admin can create a store', async () => {
  const response = await request(app)
    .post(`/api/franchise/${franchiseId}/store`)
    .set('Authorization', `Bearer ${adminAuthToken}`)
    .send({
      name: `Store ${randomName()}`,
    });

  expect(response.status).toBe(200);
  expect(response.body.id).toBeDefined();

  storeId = response.body.id;
});

test('a diner cannot create a store', async () => {
  const response = await request(app)
    .post(`/api/franchise/${franchiseId}/store`)
    .set('Authorization', `Bearer ${testUserAuthToken}`)
    .send({
      name: `Denied store ${randomName()}`,
    });

  expect(response.status).toBe(403);
  expect(response.body.message).toBe('unable to create a store');
});

//Order creation

test('a diner can create an order', async () => {
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      reportUrl: 'https://example.test/report',
      jwt: 'factory-jwt',
    }),
  });

  try {
    const response = await request(app)
      .post('/api/order')
      .set('Authorization', `Bearer ${testUserAuthToken}`)
      .send({
        franchiseId,
        storeId,
        items: [
          {
            menuId: menuItemId,
            description: 'Coverage pizza',
            price: 0.01,
          },
        ],
      });

    expect(response.status).toBe(200);
    expect(response.body.order.id).toBeDefined();
    expect(response.body.jwt).toBe('factory-jwt');
  } finally {
    fetchMock.mockRestore();
  }
});

test('GET /api/order returns the diner order and its items', async () => {
  const response = await request(app)
    .get('/api/order')
    .set('Authorization', `Bearer ${testUserAuthToken}`);

  expect(response.status).toBe(200);
  expect(response.body.orders.length).toBeGreaterThan(0);
  expect(Array.isArray(response.body.orders[0].items)).toBe(true);
});

test('the service handles a pizza factory failure', async () => {
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: false,
    json: async () => ({
      reportUrl: 'https://example.test/failed-report',
    }),
  });

  try {
    const response = await request(app)
      .post('/api/order')
      .set('Authorization', `Bearer ${testUserAuthToken}`)
      .send({
        franchiseId,
        storeId,
        items: [],
      });

    expect(response.status).toBe(500);
    expect(response.body.message).toBe(
      'Failed to fulfill order at factory'
    );
  } finally {
    fetchMock.mockRestore();
  }
});

test('an order with an unknown menu ID fails', async () => {
  const response = await request(app)
    .post('/api/order')
    .set('Authorization', `Bearer ${testUserAuthToken}`)
    .send({
      franchiseId,
      storeId,
      items: [
        {
          menuId: 999999999,
          description: 'Missing item',
          price: 0.01,
        },
      ],
    });

  expect(response.status).toBe(500);
});

//cleanup and data helpers

test('database helper methods return the expected values', () => {
  expect(DB.getOffset(3, 10)).toBe(20);
  expect(DB.getTokenSignature('header.payload.signature')).toBe('signature');
  expect(DB.getTokenSignature('invalid-token')).toBe('');
});

test('an admin can delete a store', async () => {
  const response = await request(app)
    .delete(`/api/franchise/${franchiseId}/store/${storeId}`)
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(response.status).toBe(200);
  expect(response.body.message).toBe('store deleted');
});

test('deleting a franchise requires authentication', async () => {
   const response = await request(app)
     .delete(`/api/franchise/${franchiseId}`);
 
   expect(response.status).toBe(401);
 });
 
 test('a diner cannot delete a franchise', async () => {
   const response = await request(app)
     .delete(`/api/franchise/${franchiseId}`)
     .set('Authorization', `Bearer ${testUserAuthToken}`);
 
   expect(response.status).toBe(403);
   expect(response.body.message).toBe(
     'unable to delete a franchise'
   );
});

test('a franchise can be deleted', async () => {
  const firstResponse = await request(app)
    .delete(`/api/franchise/${franchiseId}`)
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(firstResponse.status).toBe(200);

  const secondResponse = await request(app)
    .delete(`/api/franchise/${secondFranchiseId}`)
    .set('Authorization', `Bearer ${adminAuthToken}`);

  expect(secondResponse.status).toBe(200);
});

test('an authenticated user can log out', async () => {
  const response = await request(app)
    .delete('/api/auth')
    .set('Authorization', `Bearer ${testUserAuthToken}`);

  expect(response.status).toBe(200);
  expect(response.body.message).toBe('logout successful');

  const afterLogout = await request(app)
    .get('/api/user/me')
    .set('Authorization', `Bearer ${testUserAuthToken}`);

  expect(afterLogout.status).toBe(401);
});

//Helpers from the course instructions

function expectValidJwt(potentialJwt) {
  expect(potentialJwt).toMatch(
    /^[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-]*$/
  );
}

function randomName() {
  return Math.random().toString(36).substring(2, 12);
}

async function createAdminUser() {
  let user = {
    password: 'toomanysecrets',
    roles: [{ role: Role.Admin }],
  };

  user.name = randomName();
  user.email = `${user.name}@admin.com`;

  user = await DB.addUser(user);
  return { ...user, password: 'toomanysecrets' };
}