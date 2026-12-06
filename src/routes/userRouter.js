const express = require('express');
const { asyncHandler } = require('../endpointHelper.js');
const { DB, Role } = require('../database/database.js');
const { authRouter, setAuth } = require('./authRouter.js');

const userRouter = express.Router();

userRouter.docs = [
  {
    method: 'GET',
    path: '/api/user/me',
    requiresAuth: true,
    description: 'Get authenticated user',
    example: `curl -X GET localhost:3000/api/user/me -H 'Authorization: Bearer tttttt'`,
    response: { id: 1, name: '常用名字', email: 'a@jwt.com', roles: [{ role: 'admin' }] },
  },
  {
    method: 'PUT',
    path: '/api/user/:userId',
    requiresAuth: true,
    description: 'Update user',
    example: `curl -X PUT localhost:3000/api/user/1 -d '{"name":"常用名字", "email":"a@jwt.com", "password":"admin"}' -H 'Content-Type: application/json' -H 'Authorization: Bearer tttttt'`,
    response: { user: { id: 1, name: '常用名字', email: 'a@jwt.com', roles: [{ role: 'admin' }] }, token: 'tttttt' },
  },
  {
   method: 'DELETE',
   path: '/api/user/:userId',
   requiresAuth: true,
   description: 'Deletes a user. Requires an admin.',
   example: `curl -X DELETE localhost:3000/api/user/3 -H 'Authorization: Bearer tttttt'`,
   response: { message: 'user deleted' },
  },
];

// getUser
userRouter.get(
  '/me',
  authRouter.authenticateToken,
  asyncHandler(async (req, res) => {
    res.json(req.user);
  })
);

// updateUser
userRouter.put(
  '/:userId',
  authRouter.authenticateToken,
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;
    const userId = Number(req.params.userId);
    const user = req.user;

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ message: 'invalid user ID' });
    }

    if (user.id !== userId && !user.isRole(Role.Admin)) {
      return res.status(403).json({ message: 'unauthorized' });
    }

    if (
      name !== undefined &&
      (typeof name !== 'string' || name.trim().length === 0)
    ) {
      return res.status(400).json({
        message: 'name must be a non-empty string',
      });
    }

    if (
      email !== undefined &&
      (typeof email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    ) {
      return res.status(400).json({
        message: 'invalid email format',
      });
    }

    if (
      password !== undefined &&
      (typeof password !== 'string' || password.length === 0)
    ) {
      return res.status(400).json({
        message: 'password must be a non-empty string',
      });
    }

    if (
      name === undefined &&
      email === undefined &&
      password === undefined
    ) {
      return res.status(400).json({
        message: 'at least one field is required',
      });
    }

    const updatedUser = await DB.updateUser(
      userId,
      name === undefined ? undefined : name.trim(),
      email === undefined ? undefined : email.trim(),
      password
    );

    // A token for the updated account is only returned when
    // the requester is updating their own account.
    if (user.id === userId) {
      const token = await setAuth(updatedUser);
      return res.json({ user: updatedUser, token });
    }

    // An admin updating another account keeps their own identity.
    return res.json({ user: updatedUser });
  })
);

// deleteUser
userRouter.delete(
  '/:userId',
  authRouter.authenticateToken,
  asyncHandler(async (req, res) => {
    if (!req.user.isRole(Role.Admin)) {
      return res.status(403).json({ message: 'unauthorized' });
    }

    const userId = Number(req.params.userId);

    if (!Number.isSafeInteger(userId) || userId < 1) {
      return res.status(400).json({ message: 'invalid user ID' });
    }

    await DB.deleteUser(userId);

    res.json({ message: 'user deleted' });
  })
);

// listUsers
userRouter.get(
  '/',
  authRouter.authenticateToken,
  asyncHandler(async (req, res) => {
    if (!req.user.isRole(Role.Admin)) {
      return res.status(403).json({ message: 'unauthorized' });
    }

    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 10);
    const name = req.query.name ?? '*';

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger((page - 1) * limit) ||
      typeof name !== 'string'
    ) {
      return res.status(400).json({
        message: 'invalid pagination or name filter',
      });
    }

    const users = await DB.getUsers(page, limit, name);
    res.json(users);
  })
);

module.exports = userRouter;
